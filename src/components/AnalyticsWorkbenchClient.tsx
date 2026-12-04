"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, ExternalLink, Database, Lightbulb } from "lucide-react";
import { AppShell } from "./AppShell";
import { SqlLabPanel } from "./SqlLabPanel";
import { AccountingReconciliation, BusinessEventRow, SimulationConfig } from "@/lib/types";
import { formatCategoryLabel, formatSegmentLabel, formatUsd, formatNumber } from "@/lib/format";

const EXPORT_VIEWS = [
  { value: "fact_daily_pnl", label: "fact_daily_pnl (Daily P&L & Cash)" },
  { value: "fact_orders", label: "fact_orders (All Orders)" },
  { value: "fact_order_items", label: "fact_order_items (Line Items)" },
  { value: "fact_inventory_movements", label: "fact_inventory_movements (Stock Ledger)" },
  { value: "fact_marketing", label: "fact_marketing (Promo Daily ROI)" },
  { value: "fact_customer_activity", label: "fact_customer_activity (Customer Events)" },
  { value: "dim_date", label: "dim_date (Calendar Dimension)" },
  { value: "dim_customer", label: "dim_customer (Customer Agents)" },
  { value: "dim_product", label: "dim_product (Product & BOM Cost)" },
  { value: "dim_supplier", label: "dim_supplier (Supplier Reliability)" },
  { value: "dim_promotion", label: "dim_promotion (Campaigns)" },
  { value: "v_cohort_retention", label: "v_cohort_retention (Cohort Matrix)" },
  { value: "v_hourly_weekday_demand", label: "v_hourly_weekday_demand (Hourly Profile)" },
];

export interface AnalyticsDataset {
  config: SimulationConfig;
  reconciliation: AccountingReconciliation;
  daily_pnl: any[];
  dim_product: any[];
  dim_customer: any[];
  dim_supplier: any[];
  fact_marketing: any[];
  cohort_retention: any[];
  hourly_demand: any[];
  business_events: BusinessEventRow[];
  product_performance: Array<{
    id: number;
    name: string;
    category: string;
    units: number;
    gross: number;
    disc: number;
    net: number;
    cogs: number;
    gp: number;
  }>;
  category_performance: Array<{
    category: string;
    units: number;
    net: number;
    cogs: number;
    gp: number;
  }>;
  ingredient_summary: Array<{
    sku: string;
    name: string;
    unit: string;
    consumedQty: number;
    consumedCost: number;
    wasteQty: number;
    wasteCost: number;
    restockQty: number;
    restockCost: number;
  }>;
  opex_by_category: Array<{ category: string; amount: number }>;
  delivered_po_spend: number;
  gsheets_url: string | null;
}

export function AnalyticsWorkbenchClient({ data }: { data: AnalyticsDataset }) {
  const [tab, setTab] = useState<
    "executive" | "sales" | "customers" | "products" | "inventory" | "marketing" | "financial" | "sql"
  >("executive");
  const [exportView, setExportView] = useState("fact_daily_pnl");
  const [showBiGuide, setShowBiGuide] = useState(false);

  const {
    config,
    reconciliation,
    daily_pnl,
    dim_product,
    dim_customer,
    dim_supplier,
    fact_marketing,
    cohort_retention,
    hourly_demand,
    business_events,
    product_performance: prodPerfList,
    category_performance: catPerfList,
    ingredient_summary: ingWasteList,
    opex_by_category,
    delivered_po_spend: totalRestockCashOut,
    gsheets_url,
  } = data;

  const totalOrders = Number(reconciliation?.total_orders ?? 0);
  const grossRev = daily_pnl.reduce((s, d) => s + Number(d.gross_revenue), 0);
  const totalDiscounts = Number(reconciliation?.orders_discounts ?? 0);
  const netRev = Number(reconciliation?.orders_revenue ?? 0);
  const totalCogs = Number(reconciliation?.orders_cogs ?? 0);
  const grossProfit = Number(reconciliation?.orders_gross_profit ?? 0);
  const totalWaste = Number(reconciliation?.total_waste_cost ?? 0);
  const totalOpex = Number(reconciliation?.total_operating_expenses ?? 0);
  const netProfit = Number(reconciliation?.total_net_profit ?? 0);
  const aov = totalOrders > 0 ? netRev / totalOrders : 0;
  const grossMargin = netRev > 0 ? (grossProfit / netRev) * 100 : 0;
  const netMargin = netRev > 0 ? (netProfit / netRev) * 100 : 0;

  const totalCusts = dim_customer.length;
  const activeCusts = dim_customer.filter((c) => !c.is_churned).length;
  const retentionRate = totalCusts > 0 ? (activeCusts / totalCusts) * 100 : 100;
  const totalWalkaways = daily_pnl.reduce((s, d) => s + Number(d.stockout_walkaways), 0);
  const stockoutRate =
    totalOrders + totalWalkaways > 0 ? (totalWalkaways / (totalOrders + totalWalkaways)) * 100 : 0;

  // Marketing campaign rollups from fact_marketing
  const mktMap = new Map<
    string,
    { code: string; name: string; type: string; impressions: number; redemptions: number; discount: number; spend: number; attrRev: number; incrRev: number }
  >();
  for (const r of fact_marketing) {
    const cur = mktMap.get(r.promo_code) ?? {
      code: r.promo_code,
      name: r.promo_name,
      type: r.promo_type,
      impressions: 0,
      redemptions: 0,
      discount: 0,
      spend: 0,
      attrRev: 0,
      incrRev: 0,
    };
    cur.impressions += Number(r.impressions);
    cur.redemptions += Number(r.redemptions);
    cur.discount += Number(r.discount_cost);
    cur.spend += Number(r.marketing_spend);
    cur.attrRev += Number(r.attributed_revenue);
    cur.incrRev += Number(r.incremental_revenue);
    mktMap.set(r.promo_code, cur);
  }
  const mktList = Array.from(mktMap.values()).map((m) => {
    const cost = m.discount + m.spend;
    return {
      ...m,
      cost,
      convPct: m.impressions > 0 ? (m.redemptions / m.impressions) * 100 : 0,
      roiPct: cost > 0 ? ((m.incrRev - cost) / cost) * 100 : 0,
    };
  });

  const opexCatList = opex_by_category;

  // Customer segments & purchase frequency buckets
  const segMap = new Map<string, { total: number; churned: number; orders: number; spent: number }>();
  const freqBuckets = [
    { label: "0 orders", count: 0 },
    { label: "1–3 orders", count: 0 },
    { label: "4–9 orders", count: 0 },
    { label: "10–19 orders", count: 0 },
    { label: "20+ orders", count: 0 },
  ];
  for (const c of dim_customer) {
    const cur = segMap.get(c.segment) ?? { total: 0, churned: 0, orders: 0, spent: 0 };
    cur.total += 1;
    if (c.is_churned) cur.churned += 1;
    cur.orders += Number(c.total_orders);
    cur.spent += Number(c.total_spent);
    segMap.set(c.segment, cur);

    const o = Number(c.total_orders);
    if (o === 0) freqBuckets[0].count++;
    else if (o <= 3) freqBuckets[1].count++;
    else if (o <= 9) freqBuckets[2].count++;
    else if (o <= 19) freqBuckets[3].count++;
    else freqBuckets[4].count++;
  }
  const segList = Array.from(segMap.entries()).sort((a, b) => b[1].spent - a[1].spent);

  // Cohort matrix structure
  const cohortWeeks = Array.from(new Set(cohort_retention.map((r) => Number(r.cohort_week)))).sort(
    (a, b) => a - b
  );
  const maxOffset = Math.max(0, ...cohort_retention.map((r) => Number(r.week_offset)));

  // Hourly chart prep (7 AM - 7 PM)
  const hours = Array.from({ length: 13 }, (_, i) => i + 7);
  const hourlyMap = new Map<string, any>();
  for (const h of hourly_demand) {
    hourlyMap.set(`${h.sim_hour}_${h.day_type}`, h);
  }
  const maxHourlyOrders = Math.max(1, ...hourly_demand.map((h) => Number(h.order_count)));

  // Weekday vs Weekend totals
  const dayTypeSummary = ["Weekday", "Weekend"].map((dt) => {
    const rows = hourly_demand.filter((h) => h.day_type === dt);
    const orders = rows.reduce((s, r) => s + Number(r.order_count), 0);
    const rev = rows.reduce((s, r) => s + Number(r.net_revenue), 0);
    return {
      dayType: dt,
      orders,
      rev,
      aov: orders > 0 ? rev / orders : 0,
    };
  });

  // Emergent diagnostic insights computed from real live data
  const topWaste = ingWasteList[0];
  const topMarginProd = prodPerfList[0];
  const sortedMkt = [...mktList].sort((a, b) => b.roiPct - a.roiPct);
  const bestPromo = sortedMkt[0];
  const worstPromo = sortedMkt[sortedMkt.length - 1];
  const earlyDays = daily_pnl.slice(0, Math.min(7, daily_pnl.length));
  const lateDays = daily_pnl.slice(Math.max(0, daily_pnl.length - 7));
  const earlyAvgNp = earlyDays.length
    ? earlyDays.reduce((s, d) => s + Number(d.net_profit), 0) / earlyDays.length
    : 0;
  const lateAvgNp = lateDays.length
    ? lateDays.reduce((s, d) => s + Number(d.net_profit), 0) / lateDays.length
    : 0;

  const chartDays = daily_pnl.slice(-30);
  const maxChartVal = Math.max(
    10,
    ...chartDays.map((d) => Math.max(Number(d.net_revenue), Math.abs(Number(d.net_profit))))
  );

  return (
    <AppShell config={config}>
      {/* Top Header + Export & BI Bar */}
      <section className="border-b border-[#E2DACD] bg-[#EFECE4]/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
            <div>
              <div className="text-xs font-mono uppercase tracking-[0.14em] text-[#5C4B3E]">
                Star Schema Warehouse · SQL / Google Sheets / Power BI Ready
              </div>
              <h1 className="font-serif text-3xl text-[#1C1714] mt-1">
                Business Analytics Workbench
              </h1>
              <p className="mt-1.5 text-sm text-[#5C4B3E] max-w-2xl">
                100% SQL-derived metrics across {daily_pnl.length} simulated days, {formatNumber(totalOrders)} orders, and 13 Star Schema views.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {gsheets_url && (
                <a
                  href={gsheets_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#235E45] text-white text-xs font-mono uppercase tracking-wider hover:bg-[#1B4A36] transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Google Sheets Sync
                </a>
              )}

              <div className="flex items-center border border-[#1C1714] bg-white">
                <select
                  aria-label="Select Star Schema view to export"
                  value={exportView}
                  onChange={(e) => setExportView(e.target.value)}
                  className="px-2.5 py-2 text-xs font-mono bg-white text-[#1C1714] focus:outline-none max-w-[230px]"
                >
                  {EXPORT_VIEWS.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label}
                    </option>
                  ))}
                </select>
                <a
                  href={`/api/analytics/export?view=${exportView}`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#1C1714] text-[#F7F4EE] text-xs font-mono uppercase tracking-wider hover:bg-[#B45F24] transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV
                </a>
              </div>

              <button
                type="button"
                onClick={() => setShowBiGuide((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E2DACD] bg-white text-xs font-mono uppercase text-[#5C4B3E] hover:text-[#1C1714]"
              >
                <Database className="h-3.5 w-3.5" />
                Power BI / SQL
              </button>
            </div>
          </div>

          {showBiGuide && (
            <div className="mt-4 p-4 bg-white border border-[#E2DACD] text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono font-semibold uppercase text-[#1C1714]">
                  Power BI &amp; SQL Warehouse Connection
                </div>
                <button
                  type="button"
                  onClick={() => setTab("sql")}
                  className="px-2.5 py-1 bg-[#1C1714] text-[#F7F4EE] font-mono text-[11px] uppercase hover:bg-[#B45F24] transition-colors cursor-pointer"
                >
                  Open Interactive SQL Lab →
                </button>
              </div>
              <p className="text-[#5C4B3E]">
                Connect Power BI Desktop directly to Supabase PostgreSQL (<code>db.zachecpnityvaiqapxzo.supabase.co</code>, schema <code>public</code>) using Star Schema views: <code>dim_date</code>, <code>dim_customer</code>, <code>dim_product</code>, <code>dim_supplier</code>, <code>dim_promotion</code>, <code>fact_orders</code>, <code>fact_order_items</code>, <code>fact_inventory_movements</code>, <code>fact_marketing</code>, <code>fact_daily_pnl</code>. Offline bulk export script: <code>node scripts/export_star_schema_csv.mjs</code>; diagnostic SQL pack: <code>analytics/sql_case_studies.sql</code>.
              </p>
            </div>
          )}

          {/* 8-Tab Navigation */}
          <div className="flex flex-wrap items-center gap-1 mt-6 border-b border-[#E2DACD] -mb-6">
            {(
              [
                ["executive", "Executive Overview"],
                ["sales", "Sales"],
                ["customers", "Customers & Cohorts"],
                ["products", "Products"],
                ["inventory", "Inventory & Supply"],
                ["marketing", "Marketing ROI"],
                ["financial", "Financials"],
                ["sql", "SQL Lab"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-3.5 py-2.5 text-xs font-mono uppercase tracking-wider border-b-2 transition-colors ${
                  tab === key
                    ? "border-[#B45F24] text-[#1C1714] font-semibold bg-[#F7F4EE]"
                    : "border-transparent text-[#5C4B3E] hover:text-[#1C1714]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* TAB 1: EXECUTIVE OVERVIEW */}
        {tab === "executive" && (
          <>
            <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-6 py-4 border-y border-[#E2DACD]">
              <div>
                <div className="text-[11px] font-mono uppercase text-[#5C4B3E]">Net Revenue</div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                  {formatUsd(netRev)}
                </div>
                <div className="text-[11px] font-mono text-[#5C4B3E]">
                  {formatNumber(totalOrders)} orders · AOV {formatUsd(aov)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-mono uppercase text-[#5C4B3E]">Gross Profit</div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                  {formatUsd(grossProfit)}
                </div>
                <div className="text-[11px] font-mono text-[#5C4B3E]">
                  {grossMargin.toFixed(1)}% gross margin
                </div>
              </div>
              <div>
                <div className="text-[11px] font-mono uppercase text-[#5C4B3E]">Net Profit</div>
                <div
                  className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                    netProfit >= 0 ? "text-[#235E45]" : "text-[#B5382A]"
                  }`}
                >
                  {formatUsd(netProfit)}
                </div>
                <div className="text-[11px] font-mono text-[#5C4B3E]">
                  {netMargin.toFixed(1)}% net margin
                </div>
              </div>
              <div>
                <div className="text-[11px] font-mono uppercase text-[#5C4B3E]">
                  Customer Retention
                </div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                  {retentionRate.toFixed(1)}%
                </div>
                <div className="text-[11px] font-mono text-[#5C4B3E]">
                  {activeCusts}/{totalCusts} active patrons
                </div>
              </div>
              <div>
                <div className="text-[11px] font-mono uppercase text-[#5C4B3E]">
                  Waste &amp; Stockouts
                </div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#B5382A]">
                  {formatUsd(totalWaste)}
                </div>
                <div className="text-[11px] font-mono text-[#5C4B3E]">
                  {stockoutRate.toFixed(1)}% walkaway rate ({totalWalkaways})
                </div>
              </div>
            </section>

            {/* Daily Revenue vs Net Profit Chart */}
            <section className="bg-white border border-[#E2DACD] p-6">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                <div>
                  <h2 className="font-serif text-xl text-[#1C1714]">
                    Daily Net Revenue vs. Net Profit (Last {chartDays.length} Days)
                  </h2>
                  <p className="text-xs text-[#5C4B3E]">
                    Accrual Net Profit = Gross Profit − Perishable Waste − Operating Expenses.
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs font-mono">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 bg-[#1C1714]" /> Revenue
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 bg-[#235E45]" /> Profit
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 bg-[#B5382A]" /> Loss
                  </span>
                </div>
              </div>
              {chartDays.length === 0 ? (
                <div className="py-10 text-center text-sm text-[#5C4B3E]">
                  Run at least 1 day in <Link href="/ops" className="underline text-[#B45F24]">Operations</Link>.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <div className="min-w-[560px]">
                    <svg viewBox="0 0 800 220" className="w-full h-56">
                      {[0.25, 0.5, 0.75, 1].map((f) => {
                        const y = 175 - f * 150;
                        return (
                          <g key={f}>
                            <line x1={48} x2={785} y1={y} y2={y} stroke="#E2DACD" strokeDasharray="3 3" />
                            <text x={42} y={y + 4} textAnchor="end" fontSize="10" fill="#8C7A6B" fontFamily="monospace">
                              ${Math.round(maxChartVal * f)}
                            </text>
                          </g>
                        );
                      })}
                      <line x1={48} x2={785} y1={175} y2={175} stroke="#5C4B3E" strokeWidth={1} />
                      {chartDays.map((d, i) => {
                        const slotW = (785 - 58) / chartDays.length;
                        const barW = Math.max(4, Math.min(18, slotW * 0.36));
                        const x0 = 58 + i * slotW + (slotW - barW * 2 - 2) / 2;
                        const revH = (Number(d.net_revenue) / maxChartVal) * 150;
                        const np = Number(d.net_profit);
                        const npH = (Math.abs(np) / maxChartVal) * 150;
                        return (
                          <g key={d.sim_day}>
                            <rect x={x0} y={175 - revH} width={barW} height={Math.max(1, revH)} fill="#1C1714">
                              <title>{`Day ${d.sim_day}: Rev ${formatUsd(d.net_revenue)}`}</title>
                            </rect>
                            <rect
                              x={x0 + barW + 2}
                              y={np >= 0 ? 175 - npH : 175}
                              width={barW}
                              height={Math.max(1, npH)}
                              fill={np >= 0 ? "#235E45" : "#B5382A"}
                            >
                              <title>{`Day ${d.sim_day}: Net Profit ${formatUsd(np)}`}</title>
                            </rect>
                            {(chartDays.length <= 16 || i % 2 === 0) && (
                              <text x={x0 + barW} y={208} textAnchor="middle" fontSize="9" fill="#5C4B3E" fontFamily="monospace">
                                D{d.sim_day}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>
              )}
            </section>

            {/* Emergent Data Analyst Diagnostic Questions */}
            <section className="bg-white border border-[#E2DACD] p-6">
              <div className="flex items-center gap-2 mb-4">
                <Lightbulb className="h-4 w-4 text-[#B45F24]" />
                <h2 className="font-serif text-xl text-[#1C1714]">
                  Emergent Business Diagnostics (Live from SQL)
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 border border-[#E2DACD] bg-[#F7F4EE]/50">
                  <div className="font-mono uppercase font-semibold text-[#1C1714]">
                    1. Operating Leverage Trajectory
                  </div>
                  <p className="mt-1.5 text-[#5C4B3E] leading-relaxed">
                    First 7 days averaged <strong className="font-mono text-[#1C1714]">{formatUsd(earlyAvgNp)}/day</strong> net profit while fixed rent/labor weighed on smaller order volume; the latest 7 days averaged{" "}
                    <strong className={`font-mono ${lateAvgNp >= 0 ? "text-[#235E45]" : "text-[#B5382A]"}`}>
                      {formatUsd(lateAvgNp)}/day
                    </strong>{" "}
                    as repeat traffic scaled.
                  </p>
                </div>
                <div className="p-4 border border-[#E2DACD] bg-[#F7F4EE]/50">
                  <div className="font-mono uppercase font-semibold text-[#1C1714]">
                    2. Primary Spoilage Cost Driver
                  </div>
                  <p className="mt-1.5 text-[#5C4B3E] leading-relaxed">
                    {topWaste ? (
                      <>
                        <strong>{topWaste.name}</strong> generated the highest spoilage waste at{" "}
                        <strong className="font-mono text-[#B5382A]">{formatUsd(topWaste.wasteCost)}</strong>{" "}
                        ({formatNumber(topWaste.wasteQty, 1)} {topWaste.unit} spoiled). Lowering its reorder quantity in Decisions can reduce carrying waste.
                      </>
                    ) : (
                      "No spoilage waste recorded yet."
                    )}
                  </p>
                </div>
                <div className="p-4 border border-[#E2DACD] bg-[#F7F4EE]/50">
                  <div className="font-mono uppercase font-semibold text-[#1C1714]">
                    3. Highest Contribution Margin Product
                  </div>
                  <p className="mt-1.5 text-[#5C4B3E] leading-relaxed">
                    {topMarginProd ? (
                      <>
                        <strong>{topMarginProd.name}</strong> leads total contribution profit at{" "}
                        <strong className="font-mono text-[#235E45]">{formatUsd(topMarginProd.gp)}</strong> across{" "}
                        {formatNumber(topMarginProd.units)} units sold.
                      </>
                    ) : (
                      "No product sales recorded yet."
                    )}
                  </p>
                </div>
                <div className="p-4 border border-[#E2DACD] bg-[#F7F4EE]/50">
                  <div className="font-mono uppercase font-semibold text-[#1C1714]">
                    4. Promotion Incrementality Spread
                  </div>
                  <p className="mt-1.5 text-[#5C4B3E] leading-relaxed">
                    {bestPromo && worstPromo ? (
                      <>
                        Top ROI: <strong>{bestPromo.code}</strong> ({bestPromo.roiPct.toFixed(1)}% ROI, {formatUsd(bestPromo.incrRev)} incremental). Weakest ROI:{" "}
                        <strong>{worstPromo.code}</strong> ({worstPromo.roiPct.toFixed(1)}% ROI).
                      </>
                    ) : (
                      "Run through promotion windows to compare campaign ROI."
                    )}
                  </p>
                </div>
              </div>
            </section>
          </>
        )}

        {/* TAB 2: SALES ANALYTICS */}
        {tab === "sales" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-8 bg-white border border-[#E2DACD] p-6">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="font-serif text-xl">Hourly Demand Curve (Weekday vs. Weekend)</h2>
                    <p className="text-xs text-[#5C4B3E]">Orders by hour of day (7:00 AM – 7:00 PM)</p>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-mono">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 bg-[#1C1714]" /> Weekday
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 bg-[#B45F24]" /> Weekend
                    </span>
                  </div>
                </div>
                <svg viewBox="0 0 720 210" className="w-full h-52">
                  <line x1={40} x2={705} y1={180} y2={180} stroke="#5C4B3E" />
                  {hours.map((hr, i) => {
                    const wk = Number(hourlyMap.get(`${hr}_Weekday`)?.order_count ?? 0);
                    const we = Number(hourlyMap.get(`${hr}_Weekend`)?.order_count ?? 0);
                    const slot = (705 - 50) / hours.length;
                    const bw = Math.max(6, slot * 0.34);
                    const x0 = 50 + i * slot + (slot - bw * 2 - 2) / 2;
                    const h1 = (wk / maxHourlyOrders) * 155;
                    const h2 = (we / maxHourlyOrders) * 155;
                    return (
                      <g key={hr}>
                        <rect x={x0} y={180 - h1} width={bw} height={Math.max(1, h1)} fill="#1C1714">
                          <title>{`${hr}:00 Weekday: ${wk} orders`}</title>
                        </rect>
                        <rect x={x0 + bw + 2} y={180 - h2} width={bw} height={Math.max(1, h2)} fill="#B45F24">
                          <title>{`${hr}:00 Weekend: ${we} orders`}</title>
                        </rect>
                        <text x={x0 + bw} y={196} textAnchor="middle" fontSize="10" fill="#5C4B3E" fontFamily="monospace">
                          {hr}h
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </section>

              <section className="lg:col-span-4 bg-white border border-[#E2DACD] overflow-x-auto">
                <div className="px-5 py-3.5 border-b border-[#E2DACD] bg-[#EFECE4]/60 font-serif text-lg">
                  Weekday vs. Weekend
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2DACD] font-mono uppercase text-[#5C4B3E]">
                      <th className="py-2.5 px-4">Type</th>
                      <th className="py-2.5 px-3 text-right">Orders</th>
                      <th className="py-2.5 px-3 text-right">Revenue</th>
                      <th className="py-2.5 px-4 text-right">AOV</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DACD]">
                    {dayTypeSummary.map((d) => (
                      <tr key={d.dayType}>
                        <td className="py-3 px-4 font-medium">{d.dayType}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">{d.orders}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">{formatUsd(d.rev)}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{formatUsd(d.aov)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="px-5 py-3 border-y border-[#E2DACD] bg-[#EFECE4]/60 font-serif text-lg">
                  Revenue by Category
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2DACD] font-mono uppercase text-[#5C4B3E]">
                      <th className="py-2 px-4">Category</th>
                      <th className="py-2 px-3 text-right">Units</th>
                      <th className="py-2 px-4 text-right">Net Rev</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DACD]">
                    {catPerfList.map((st) => (
                      <tr key={st.category}>
                        <td className="py-2.5 px-4 font-medium">{formatCategoryLabel(st.category)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{st.units}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                          {formatUsd(st.net)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </div>

            <section className="bg-white border border-[#E2DACD] overflow-x-auto">
              <div className="px-5 py-3.5 border-b border-[#E2DACD] bg-[#EFECE4]/60 font-serif text-lg">
                Daily Revenue &amp; Order Volume
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2DACD] font-mono uppercase text-[#5C4B3E]">
                    <th className="py-2.5 px-4">Day</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3 text-right">Orders</th>
                    <th className="py-2.5 px-3 text-right">Gross Rev</th>
                    <th className="py-2.5 px-3 text-right">Discounts</th>
                    <th className="py-2.5 px-3 text-right">Net Rev</th>
                    <th className="py-2.5 px-4 text-right">AOV</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DACD]">
                  {[...daily_pnl].reverse().slice(0, 20).map((d) => (
                    <tr key={d.sim_day}>
                      <td className="py-2 px-4 font-mono">D{String(d.sim_day).padStart(3, "0")}</td>
                      <td className="py-2 px-3 font-mono text-[#5C4B3E]">{d.sim_date}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{d.total_orders}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatUsd(d.gross_revenue)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#B45F24]">
                        {formatUsd(d.discount_total)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">
                        {formatUsd(d.net_revenue)}
                      </td>
                      <td className="py-2 px-4 text-right font-mono tabular-nums">{formatUsd(d.avg_order_value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {/* TAB 3: CUSTOMERS & COHORT RETENTION */}
        {tab === "customers" && (
          <div className="space-y-6">
            <section className="bg-white border border-[#E2DACD] overflow-x-auto p-5">
              <div className="mb-3">
                <h2 className="font-serif text-xl">Weekly Acquisition Cohort Retention Matrix</h2>
                <p className="text-xs text-[#5C4B3E]">
                  Percentage of each weekly cohort placing completed orders in subsequent simulation weeks.
                </p>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2DACD] font-mono uppercase text-[#5C4B3E]">
                    <th className="py-2.5 px-3">Cohort</th>
                    <th className="py-2.5 px-3 text-right">Size</th>
                    {Array.from({ length: maxOffset + 1 }, (_, w) => (
                      <th key={w} className="py-2.5 px-3 text-center">
                        Wk +{w}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DACD]">
                  {cohortWeeks.map((cw) => {
                    const rows = cohort_retention.filter((r) => Number(r.cohort_week) === cw);
                    const size = rows[0]?.cohort_size ?? 0;
                    return (
                      <tr key={cw}>
                        <td className="py-2.5 px-3 font-mono font-medium">Week {cw}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{size}</td>
                        {Array.from({ length: maxOffset + 1 }, (_, w) => {
                          const cell = rows.find((r) => Number(r.week_offset) === w);
                          if (!cell) {
                            return (
                              <td key={w} className="py-2.5 px-3 text-center font-mono text-[#8C7A6B]">
                                —
                              </td>
                            );
                          }
                          const pct = Number(cell.retention_rate_pct);
                          const bgOpacity = Math.min(0.85, Math.max(0.08, pct / 100));
                          return (
                            <td
                              key={w}
                              className="py-2.5 px-3 text-center font-mono tabular-nums border border-[#F7F4EE]"
                              style={{
                                backgroundColor: `rgba(35, 94, 69, ${bgOpacity})`,
                                color: bgOpacity > 0.45 ? "#FFFFFF" : "#1C1714",
                              }}
                              title={`${cell.active_customers}/${size} active · ${formatUsd(cell.cohort_revenue)}`}
                            >
                              {pct.toFixed(0)}%
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-7 bg-white border border-[#E2DACD] overflow-x-auto">
                <div className="px-5 py-3.5 border-b border-[#E2DACD] bg-[#EFECE4]/60 font-serif text-lg">
                  Customer Segment LTV &amp; Churn
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2DACD] font-mono uppercase text-[#5C4B3E]">
                      <th className="py-2.5 px-4">Segment</th>
                      <th className="py-2.5 px-3 text-right">Agents</th>
                      <th className="py-2.5 px-3 text-right">Churned</th>
                      <th className="py-2.5 px-3 text-right">Avg Orders</th>
                      <th className="py-2.5 px-3 text-right">Avg LTV</th>
                      <th className="py-2.5 px-4 text-right">Total Rev</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DACD]">
                    {segList.map(([seg, st]) => (
                      <tr key={seg}>
                        <td className="py-2.5 px-4 font-medium">{formatSegmentLabel(seg)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{st.total}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#B5382A]">
                          {st.churned}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {(st.orders / Math.max(1, st.total)).toFixed(1)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatUsd(st.spent / Math.max(1, st.total))}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                          {formatUsd(st.spent)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section className="lg:col-span-5 bg-white border border-[#E2DACD] p-5">
                <h2 className="font-serif text-lg mb-4">Purchase Frequency Distribution</h2>
                <div className="space-y-3">
                  {freqBuckets.map((b) => {
                    const pct = totalCusts > 0 ? (b.count / totalCusts) * 100 : 0;
                    return (
                      <div key={b.label} className="text-xs">
                        <div className="flex justify-between font-mono mb-1">
                          <span>{b.label}</span>
                          <span>
                            {b.count} ({pct.toFixed(0)}%)
                          </span>
                        </div>
                        <div className="h-2.5 bg-[#EFECE4]">
                          <div className="h-full bg-[#1C1714]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>
        )}

        {/* TAB 4: PRODUCT ANALYTICS */}
        {tab === "products" && (
          <section className="bg-white border border-[#E2DACD] overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-[#E2DACD] bg-[#EFECE4]/60 font-serif text-lg">
              Product Contribution Margin &amp; Profitability Ranking
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2DACD] font-mono uppercase text-[#5C4B3E]">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3 text-right">Units Sold</th>
                  <th className="py-3 px-3 text-right">Discounts</th>
                  <th className="py-3 px-3 text-right">Net Revenue</th>
                  <th className="py-3 px-3 text-right">Total COGS</th>
                  <th className="py-3 px-3 text-right">Contribution Profit</th>
                  <th className="py-3 px-3 text-right">Realized Margin</th>
                  <th className="py-3 px-4 text-right">Stock Ready</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DACD]">
                {prodPerfList.map((p) => {
                  const dim = dim_product.find((d) => Number(d.product_id) === p.id);
                  const realizedM = p.net > 0 ? (p.gp / p.net) * 100 : 0;
                  return (
                    <tr key={p.id} className="hover:bg-[#F7F4EE]/60">
                      <td className="py-2.5 px-4 font-medium">{p.name}</td>
                      <td className="py-2.5 px-3 text-[#5C4B3E]">{formatCategoryLabel(p.category)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                        {formatNumber(p.units)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#B45F24]">
                        {formatUsd(p.disc)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                        {formatUsd(p.net)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5C4B3E]">
                        {formatUsd(p.cogs)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#235E45]">
                        {formatUsd(p.gp)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {realizedM.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {dim ? `${dim.max_producible_units} units` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        )}

        {/* TAB 5: INVENTORY & SUPPLY CHAIN */}
        {tab === "inventory" && (
          <div className="space-y-6">
            <section className="bg-white border border-[#E2DACD] overflow-x-auto">
              <div className="px-5 py-3.5 border-b border-[#E2DACD] bg-[#EFECE4]/60 font-serif text-lg">
                Ingredient Consumption, Restock &amp; Spoilage Breakdown
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2DACD] font-mono uppercase text-[#5C4B3E]">
                    <th className="py-2.5 px-4">SKU</th>
                    <th className="py-2.5 px-3">Ingredient</th>
                    <th className="py-2.5 px-3 text-right">Used Qty</th>
                    <th className="py-2.5 px-3 text-right">Used Cost</th>
                    <th className="py-2.5 px-3 text-right">Spoiled Qty</th>
                    <th className="py-2.5 px-3 text-right">Waste Cost</th>
                    <th className="py-2.5 px-4 text-right">Restock Spend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DACD]">
                  {ingWasteList.map((ing) => (
                    <tr key={ing.sku}>
                      <td className="py-2.5 px-4 font-mono text-[#5C4B3E]">{ing.sku}</td>
                      <td className="py-2.5 px-3 font-medium">{ing.name}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatNumber(ing.consumedQty, 1)} {ing.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatUsd(ing.consumedCost)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#B5382A]">
                        {formatNumber(ing.wasteQty, 1)} {ing.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#B5382A]">
                        {formatUsd(ing.wasteCost)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatUsd(ing.restockCost)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="bg-white border border-[#E2DACD] overflow-x-auto">
              <div className="px-5 py-3.5 border-b border-[#E2DACD] bg-[#EFECE4]/60 font-serif text-lg">
                Supplier Performance &amp; Lead-Time Reliability
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2DACD] font-mono uppercase text-[#5C4B3E]">
                    <th className="py-2.5 px-4">Supplier</th>
                    <th className="py-2.5 px-3 text-right">Base Lead</th>
                    <th className="py-2.5 px-3 text-right">Reliability</th>
                    <th className="py-2.5 px-3 text-right">Total POs</th>
                    <th className="py-2.5 px-3 text-right">Delayed POs</th>
                    <th className="py-2.5 px-3 text-right">Avg Delay</th>
                    <th className="py-2.5 px-4 text-right">Delivered Spend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DACD]">
                  {dim_supplier.map((s) => (
                    <tr key={s.supplier_id}>
                      <td className="py-2.5 px-4 font-medium">{s.supplier_name}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{s.base_lead_time_days}d</td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {(Number(s.reliability_score) * 100).toFixed(0)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{s.total_pos}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#B45F24]">
                        {s.delayed_pos}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {Number(s.avg_delay_days).toFixed(2)}d
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                        {formatUsd(s.total_spend)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {/* TAB 6: MARKETING ANALYTICS */}
        {tab === "marketing" && (
          <div className="space-y-6">
            <section className="grid grid-cols-2 md:grid-cols-4 gap-6 py-4 border-y border-[#E2DACD]">
              <div>
                <div className="text-[11px] font-mono uppercase text-[#5C4B3E]">Total Discounts</div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#B45F24]">
                  {formatUsd(totalDiscounts)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-mono uppercase text-[#5C4B3E]">Ad Spend</div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                  {formatUsd(reconciliation?.total_marketing_expenses)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-mono uppercase text-[#5C4B3E]">
                  Incremental Sales
                </div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#235E45]">
                  {formatUsd(mktList.reduce((s, m) => s + m.incrRev, 0))}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-mono uppercase text-[#5C4B3E]">
                  Discount % of Gross
                </div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                  {(grossRev > 0 ? (totalDiscounts / grossRev) * 100 : 0).toFixed(1)}%
                </div>
              </div>
            </section>

            <section className="bg-white border border-[#E2DACD] overflow-x-auto">
              <div className="px-5 py-3.5 border-b border-[#E2DACD] bg-[#EFECE4]/60 font-serif text-lg">
                Campaign Attribution &amp; ROI Breakdown
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2DACD] font-mono uppercase text-[#5C4B3E]">
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-3">Campaign</th>
                    <th className="py-3 px-3 text-right">Impressions</th>
                    <th className="py-3 px-3 text-right">Redemptions</th>
                    <th className="py-3 px-3 text-right">Conv %</th>
                    <th className="py-3 px-3 text-right">Discount Cost</th>
                    <th className="py-3 px-3 text-right">Ad Spend</th>
                    <th className="py-3 px-3 text-right">Attr Rev</th>
                    <th className="py-3 px-3 text-right">Incr Rev</th>
                    <th className="py-3 px-4 text-right">ROI %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DACD]">
                  {mktList.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-8 text-center text-[#5C4B3E]">
                        No campaign activity recorded yet.
                      </td>
                    </tr>
                  ) : (
                    mktList.map((m) => (
                      <tr key={m.code}>
                        <td className="py-2.5 px-4 font-mono font-semibold">{m.code}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium">{m.name}</div>
                          <div className="text-[11px] font-mono text-[#5C4B3E]">{m.type}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatNumber(m.impressions)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                          {formatNumber(m.redemptions)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {m.convPct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#B45F24]">
                          {formatUsd(m.discount)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatUsd(m.spend)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatUsd(m.attrRev)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                          {formatUsd(m.incrRev)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                            m.roiPct >= 0 ? "text-[#235E45]" : "text-[#B5382A]"
                          }`}
                        >
                          {m.roiPct.toFixed(1)}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {/* TAB 7: FINANCIAL ANALYTICS */}
        {tab === "financial" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-6 bg-white border border-[#E2DACD] p-6">
              <h2 className="font-serif text-xl mb-4">Cumulative Accrual Income Statement</h2>
              <div className="divide-y divide-[#E2DACD] text-sm font-mono tabular-nums">
                <div className="py-2.5 flex justify-between">
                  <span className="font-sans text-[#5C4B3E]">Gross Sales Revenue</span>
                  <span>{formatUsd(grossRev)}</span>
                </div>
                <div className="py-2.5 flex justify-between text-[#B45F24]">
                  <span className="font-sans">Less: Promotional Discounts</span>
                  <span>-{formatUsd(totalDiscounts)}</span>
                </div>
                <div className="py-2.5 flex justify-between font-semibold bg-[#F7F4EE]/70 px-2">
                  <span className="font-sans">Net Revenue</span>
                  <span>{formatUsd(netRev)}</span>
                </div>
                <div className="py-2.5 flex justify-between text-[#5C4B3E]">
                  <span className="font-sans">Less: Cost of Goods Sold (COGS)</span>
                  <span>-{formatUsd(totalCogs)}</span>
                </div>
                <div className="py-2.5 flex justify-between font-semibold bg-[#F7F4EE]/70 px-2">
                  <span className="font-sans">Gross Profit ({grossMargin.toFixed(1)}%)</span>
                  <span>{formatUsd(grossProfit)}</span>
                </div>
                <div className="py-2.5 flex justify-between text-[#B5382A]">
                  <span className="font-sans">Less: Perishable Spoilage &amp; Waste</span>
                  <span>-{formatUsd(totalWaste)}</span>
                </div>
                {opexCatList.map((item) => (
                  <div key={item.category} className="py-2 flex justify-between text-xs text-[#5C4B3E]">
                    <span className="font-sans capitalize pl-3">
                      OpEx — {item.category.replace("_", " ")}
                    </span>
                    <span>-{formatUsd(item.amount)}</span>
                  </div>
                ))}
                <div className="py-3 flex justify-between font-semibold text-base bg-[#EFECE4] px-2">
                  <span className="font-sans">Net Profit ({netMargin.toFixed(1)}%)</span>
                  <span className={netProfit >= 0 ? "text-[#235E45]" : "text-[#B5382A]"}>
                    {formatUsd(netProfit)}
                  </span>
                </div>
              </div>
            </section>

            <section className="lg:col-span-6 space-y-6">
              <div className="bg-white border border-[#E2DACD] p-6">
                <h2 className="font-serif text-xl mb-4">Cash Flow Bridge (Day 0 → Day {config.current_sim_day})</h2>
                <div className="divide-y divide-[#E2DACD] text-sm font-mono tabular-nums">
                  <div className="py-2.5 flex justify-between">
                    <span className="font-sans text-[#5C4B3E]">Starting Cash Capital</span>
                    <span>{formatUsd(config.starting_cash)}</span>
                  </div>
                  <div className="py-2.5 flex justify-between text-[#235E45]">
                    <span className="font-sans">+ Customer Payments Captured</span>
                    <span>+{formatUsd(netRev)}</span>
                  </div>
                  <div className="py-2.5 flex justify-between text-[#B5382A]">
                    <span className="font-sans">− Operating Expenses Paid</span>
                    <span>-{formatUsd(totalOpex)}</span>
                  </div>
                  <div className="py-2.5 flex justify-between text-[#B5382A]">
                    <span className="font-sans">− Delivered Supplier POs Paid</span>
                    <span>-{formatUsd(totalRestockCashOut)}</span>
                  </div>
                  <div className="py-3 flex justify-between font-semibold text-base bg-[#EFECE4] px-2">
                    <span className="font-sans">Ending Cash Balance</span>
                    <span>{formatUsd(config.cash_balance)}</span>
                  </div>
                </div>
              </div>

              {business_events.length > 0 && (
                <div className="bg-white border border-[#E2DACD] p-5">
                  <div className="text-xs font-mono uppercase font-semibold text-[#5C4B3E] mb-2">
                    Business Events Affecting Financials ({business_events.length})
                  </div>
                  <ul className="space-y-1.5 text-xs">
                    {business_events.slice(0, 6).map((ev) => (
                      <li key={ev.id} className="flex justify-between gap-2">
                        <span className="text-[#1C1714]">{ev.title}</span>
                        <span className="font-mono text-[#5C4B3E] shrink-0">
                          D{ev.start_sim_day}–D{ev.end_sim_day}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 8: INTERACTIVE SQL LAB */}
        {tab === "sql" && <SqlLabPanel />}
      </div>
    </AppShell>
  );
}
