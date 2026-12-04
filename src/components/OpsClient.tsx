"use client";

import { useState, useCallback, useEffect } from "react";
import Link from "next/link";
import {
  Play,
  Pause,
  FastForward,
  RotateCcw,
  Lock,
  LogIn,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import { AppShell } from "./AppShell";
import {
  AccountingReconciliation,
  AuthUserProfile,
  BusinessEventRow,
  CustomerAgent,
  DailyMetricRow,
  IngredientWithSupplier,
  InventoryMovementRow,
  OperatingExpenseRow,
  OrderWithDetails,
  ProductCatalogItem,
  PromotionDailyStat,
  PromotionRow,
  SimulationConfig,
  SupplierOrderRow,
  UserRole,
} from "@/lib/types";
import {
  formatNumber,
  formatSegmentLabel,
  formatSimDate,
  formatSimHour,
  formatUsd,
} from "@/lib/format";

interface OpsInitialData {
  currentUser: AuthUserProfile | null;
  config: SimulationConfig;
  reconciliation: AccountingReconciliation;
  catalog: ProductCatalogItem[];
  orders: OrderWithDetails[];
  ingredients: IngredientWithSupplier[];
  customers: CustomerAgent[];
  movements: InventoryMovementRow[];
  daily_metrics: DailyMetricRow[];
  supplier_orders: SupplierOrderRow[];
  promotions: PromotionRow[];
  promotion_stats: PromotionDailyStat[];
  operating_expenses: OperatingExpenseRow[];
  business_events: BusinessEventRow[];
  active_customers_count: number;
  churned_customers_count: number;
}

export function OpsClient({ initialData }: { initialData: OpsInitialData }) {
  const [user, setUser] = useState<AuthUserProfile | null>(initialData.currentUser);
  const canManage = !!user && (user.role === "admin" || user.role === "manager");
  const isAdmin = user?.role === "admin";

  const [teamUsers, setTeamUsers] = useState<AuthUserProfile[]>([]);
  const [teamLoaded, setTeamLoaded] = useState(false);
  const [teamMsg, setTeamMsg] = useState<string | null>(null);
  const [roleUpdatingId, setRoleUpdatingId] = useState<string | null>(null);

  const [config, setConfig] = useState(initialData.config);
  const [reconciliation, setReconciliation] = useState(initialData.reconciliation);
  const [catalog, setCatalog] = useState(initialData.catalog);
  const [orders, setOrders] = useState(initialData.orders);
  const [ingredients, setIngredients] = useState(initialData.ingredients);
  const [customers, setCustomers] = useState(initialData.customers);
  const [movements, setMovements] = useState(initialData.movements);
  const [dailyMetrics, setDailyMetrics] = useState(initialData.daily_metrics);
  const [supplierOrders, setSupplierOrders] = useState(initialData.supplier_orders);
  const [promotions, setPromotions] = useState(initialData.promotions);
  const [promoStats, setPromoStats] = useState(initialData.promotion_stats);
  const [opexList, setOpexList] = useState(initialData.operating_expenses);
  const [businessEvents, setBusinessEvents] = useState(initialData.business_events);
  const [activeCustCount, setActiveCustCount] = useState(initialData.active_customers_count);
  const [churnedCustCount, setChurnedCustCount] = useState(initialData.churned_customers_count);

  const [tab, setTab] = useState<
    "orders" | "inventory" | "supply_waste" | "marketing" | "events_opex" | "customers" | "daily" | "team"
  >("orders");
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [seedInput, setSeedInput] = useState(String(initialData.config.seed));

  const refreshAll = useCallback(async () => {
    const [stateRes, dataRes] = await Promise.all([
      fetch("/api/state", { cache: "no-store" }),
      fetch("/api/ops/data", { cache: "no-store" }),
    ]);
    if (stateRes.ok) {
      const s = await stateRes.json();
      setConfig(s.config);
      setCatalog(s.catalog);
      setReconciliation(s.reconciliation);
    }
    if (dataRes.ok) {
      const d = await dataRes.json();
      setOrders(d.orders);
      setIngredients(d.ingredients);
      setCustomers(d.customers);
      setMovements(d.movements);
      setDailyMetrics(d.daily_metrics);
      setReconciliation(d.reconciliation);
      setCatalog(d.catalog);
      setSupplierOrders(d.supplier_orders ?? []);
      setPromotions(d.promotions ?? []);
      setPromoStats(d.promotion_stats ?? []);
      setOpexList(d.operating_expenses ?? []);
      setBusinessEvents(d.business_events ?? []);
      if (typeof d.active_customers_count === "number") setActiveCustCount(d.active_customers_count);
      if (typeof d.churned_customers_count === "number") setChurnedCustCount(d.churned_customers_count);
    }
  }, []);

  useEffect(() => {
    if (config.status !== "running") return;
    const id = setInterval(() => {
      refreshAll();
    }, 15000);
    return () => clearInterval(id);
  }, [config.status, refreshAll]);

  const loadTeamUsers = useCallback(async () => {
    try {
      const res = await fetch("/api/ops/users", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.ok && Array.isArray(data.users)) {
        setTeamUsers(data.users);
        setTeamLoaded(true);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (isAdmin && !teamLoaded) {
      loadTeamUsers();
    }
  }, [isAdmin, teamLoaded, loadTeamUsers]);

  const handleRoleChange = async (userId: string, nextRole: UserRole) => {
    setRoleUpdatingId(userId);
    setTeamMsg(null);
    setActionError(null);
    try {
      const res = await fetch("/api/ops/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: userId, role: nextRole }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setActionError(data.error || "Failed to update role");
        return;
      }
      setTeamUsers((prev) => prev.map((u) => (u.id === userId ? data.user : u)));
      if (user && userId === user.id) {
        setUser(data.user);
      }
      setTeamMsg(`Updated ${data.user.display_name} to ${data.user.role.toUpperCase()}.`);
    } finally {
      setRoleUpdatingId(null);
    }
  };

  const runSimAction = async (label: string, payload: Record<string, unknown>) => {
    setBusyMsg(label);
    setActionError(null);
    try {
      const res = await fetch("/api/ops/sim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (res.status === 401) setUser(null);
        setActionError(data.error || "Command failed");
        return false;
      }
      await refreshAll();
      return true;
    } catch {
      setActionError("Network error executing simulation command.");
      return false;
    } finally {
      setBusyMsg(null);
    }
  };

  const handleAdvanceDays = async (totalDays: number) => {
    if (totalDays <= 15) {
      await runSimAction(`Simulating +${totalDays} day${totalDays > 1 ? "s" : ""}...`, {
        action: "advance_days",
        days: totalDays,
      });
      return;
    }
    let remaining = totalDays;
    let batch = 1;
    const totalBatches = Math.ceil(totalDays / 15);
    while (remaining > 0) {
      const chunk = Math.min(15, remaining);
      setBusyMsg(`Simulating batch ${batch}/${totalBatches} (+${chunk} days)...`);
      setActionError(null);
      const res = await fetch("/api/ops/sim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "advance_days", days: chunk }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (res.status === 401) setUser(null);
        setActionError(data.error || "Batch simulation failed");
        break;
      }
      remaining -= chunk;
      batch += 1;
    }
    setBusyMsg(null);
    await refreshAll();
  };

  const cumRev = Number(reconciliation?.orders_revenue ?? 0);
  const cumGp = Number(reconciliation?.orders_gross_profit ?? 0);
  const cumWaste = Number(reconciliation?.total_waste_cost ?? 0);
  const cumOpex = Number(reconciliation?.total_operating_expenses ?? 0);
  const cumNetProfit = Number(reconciliation?.total_net_profit ?? 0);
  const grossMarginPct = cumRev > 0 ? (cumGp / cumRev) * 100 : 0;
  const netMarginPct = cumRev > 0 ? (cumNetProfit / cumRev) * 100 : 0;
  const activeCusts = activeCustCount;
  const churnedCusts = churnedCustCount;
  const activeEvents = businessEvents.filter((e) => e.is_active);
  const wasteMovements = movements.filter((m) => m.movement_type === "spoilage_waste");

  // Aggregate promo stats by promotion_id
  const promoRollup = new Map<
    number,
    { impressions: number; redemptions: number; discount: number; spend: number; attrRev: number; incrRev: number }
  >();
  for (const s of promoStats) {
    const cur = promoRollup.get(s.promotion_id) ?? {
      impressions: 0,
      redemptions: 0,
      discount: 0,
      spend: 0,
      attrRev: 0,
      incrRev: 0,
    };
    cur.impressions += Number(s.impressions);
    cur.redemptions += Number(s.redemptions);
    cur.discount += Number(s.discount_cost);
    cur.spend += Number(s.marketing_spend);
    cur.attrRev += Number(s.attributed_revenue);
    cur.incrRev += Number(s.incremental_revenue);
    promoRollup.set(s.promotion_id, cur);
  }

  return (
    <AppShell config={config} initialUser={user}>
      {/* Simulation Control Ribbon */}
      <section className="border-b border-[#E2DACD] bg-[#EFECE4]/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5 text-xs font-mono uppercase tracking-[0.14em] text-[#5C4B3E]">
                <span>Autonomous Business Operations</span>
                <span>·</span>
                <span>{formatSimDate(config.sim_start_date, Number(config.current_sim_day))}</span>
              </div>
              <h1 className="font-serif text-2xl sm:text-3xl text-[#1C1714] mt-0.5">
                Simulation Engine &amp; Operational Ledger
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!user ? (
                <Link
                  href="/login?next=/ops"
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#1C1714] text-[#F7F4EE] text-xs font-mono uppercase tracking-wider hover:bg-[#B45F24] transition-colors"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign In to Manage
                </Link>
              ) : !canManage ? (
                <div className="inline-flex items-center gap-2 px-3 py-2 border border-[#E2DACD] bg-white text-xs font-mono text-[#5C4B3E]">
                  <Lock className="h-3.5 w-3.5 text-[#B45F24]" />
                  Member (Read-Only · Ask Admin for Manager access)
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={!!busyMsg}
                    onClick={() =>
                      runSimAction(
                        config.status === "running" ? "Pausing..." : "Starting autonomous clock...",
                        {
                          action: "set_control",
                          status: config.status === "running" ? "paused" : "running",
                        }
                      )
                    }
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-mono uppercase tracking-wider border transition-colors ${
                      config.status === "running"
                        ? "bg-[#235E45] text-white border-[#235E45]"
                        : "bg-white text-[#1C1714] border-[#1C1714] hover:bg-[#1C1714] hover:text-white"
                    }`}
                  >
                    {config.status === "running" ? (
                      <>
                        <Pause className="h-3.5 w-3.5" /> Pause
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" /> Start Auto
                      </>
                    )}
                  </button>

                  <select
                    aria-label="Simulation speed"
                    disabled={!!busyMsg}
                    value={String(Number(config.speed_multiplier))}
                    onChange={(e) =>
                      runSimAction("Updating speed...", {
                        action: "set_control",
                        speed_multiplier: Number(e.target.value),
                      })
                    }
                    className="px-2.5 py-2 text-xs font-mono bg-white border border-[#E2DACD] text-[#1C1714]"
                  >
                    <option value="1">1× (5m/day)</option>
                    <option value="4">4× (75s/day)</option>
                    <option value="12">12× (25s/day)</option>
                  </select>

                  <div className="h-6 w-px bg-[#E2DACD] mx-1 hidden sm:block" />

                  <button
                    type="button"
                    disabled={!!busyMsg}
                    onClick={() => handleAdvanceDays(1)}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-mono uppercase bg-white border border-[#1C1714] text-[#1C1714] hover:bg-[#1C1714] hover:text-white disabled:opacity-50 transition-colors"
                  >
                    <FastForward className="h-3.5 w-3.5" /> +1 Day
                  </button>
                  <button
                    type="button"
                    disabled={!!busyMsg}
                    onClick={() => handleAdvanceDays(7)}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-mono uppercase bg-white border border-[#1C1714] text-[#1C1714] hover:bg-[#1C1714] hover:text-white disabled:opacity-50 transition-colors"
                  >
                    +7 Days
                  </button>
                  <button
                    type="button"
                    disabled={!!busyMsg}
                    onClick={() => handleAdvanceDays(30)}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-mono uppercase bg-white border border-[#1C1714] text-[#1C1714] hover:bg-[#1C1714] hover:text-white disabled:opacity-50 transition-colors"
                  >
                    +30 Days
                  </button>

                  {isAdmin && (
                    <div className="flex items-center border border-[#E2DACD] bg-white">
                      <input
                        type="number"
                        value={seedInput}
                        onChange={(e) => setSeedInput(e.target.value)}
                        className="w-24 px-2 py-1.5 text-xs font-mono focus:outline-none"
                        aria-label="Deterministic seed"
                      />
                      <button
                        type="button"
                        disabled={!!busyMsg}
                        onClick={() => {
                          if (window.confirm("Reset simulation back to Day 0 with this seed?")) {
                            runSimAction("Resetting simulation...", {
                              action: "reset_simulation",
                              seed: Number(seedInput) || 20260101,
                            });
                          }
                        }}
                        className="px-2.5 py-2 text-xs font-mono uppercase text-[#B5382A] border-l border-[#E2DACD] hover:bg-[#B5382A]/10 inline-flex items-center gap-1"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Reset
                      </button>
                    </div>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={refreshAll}
                className="p-2 border border-[#E2DACD] bg-white text-[#5C4B3E] hover:text-[#1C1714]"
                title="Refresh Ledger"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {(busyMsg || actionError) && (
            <div className="mt-3 text-xs font-mono flex items-center gap-2">
              {busyMsg && <span className="text-[#B45F24]">{busyMsg}</span>}
              {actionError && <span className="text-[#B5382A]">{actionError}</span>}
            </div>
          )}
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Active Business Events Banner (if any) */}
        {activeEvents.length > 0 && (
          <section className="border border-[#B45F24]/40 bg-[#B45F24]/5 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-mono">
              <span className="uppercase font-semibold text-[#B45F24] mr-2">
                Active Market Events ({activeEvents.length}):
              </span>
              {activeEvents.map((ev, i) => (
                <span key={ev.id} className="text-[#1C1714]">
                  {i > 0 && " · "}
                  <strong>{ev.title}</strong> (D{ev.start_sim_day}–D{ev.end_sim_day})
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setTab("events_opex")}
              className="text-xs font-mono underline text-[#B45F24]"
            >
              Inspect Events →
            </button>
          </section>
        )}

        {/* Accounting Reconciliation Audit Bar (10 Checks) */}
        <section className="border border-[#E2DACD] bg-white p-4 sm:p-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              {reconciliation?.is_reconciled ? (
                <CheckCircle2 className="h-4 w-4 text-[#235E45] shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-[#B5382A] shrink-0" />
              )}
              <div>
                <div className="text-xs font-mono uppercase tracking-wider font-semibold text-[#1C1714]">
                  SQL Double-Check Accounting Audit (10 Invariants) —{" "}
                  <span
                    className={
                      reconciliation?.is_reconciled ? "text-[#235E45]" : "text-[#B5382A]"
                    }
                  >
                    {reconciliation?.is_reconciled ? "RECONCILED (0.0000 DRIFT)" : "VARIANCE DETECTED"}
                  </span>
                </div>
                <div className="text-xs text-[#5C4B3E] mt-0.5">
                  Orders = Items = Payments · Discounts = Redemptions · COGS = Consumption · Waste = Spoilage · OpEx = Daily P&amp;L
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs font-mono tabular-nums border-t lg:border-t-0 pt-3 lg:pt-0 border-[#E2DACD]">
              <div>
                <div className="text-[#8C7A6B]">ORDERS REV</div>
                <div className="font-semibold">{formatUsd(reconciliation?.orders_revenue)}</div>
              </div>
              <div>
                <div className="text-[#8C7A6B]">DISCOUNTS</div>
                <div className="font-semibold">{formatUsd(reconciliation?.orders_discounts)}</div>
              </div>
              <div>
                <div className="text-[#8C7A6B]">COGS</div>
                <div className="font-semibold">{formatUsd(reconciliation?.orders_cogs, 2)}</div>
              </div>
              <div>
                <div className="text-[#8C7A6B]">WASTE</div>
                <div className="font-semibold">{formatUsd(cumWaste, 2)}</div>
              </div>
              <div>
                <div className="text-[#8C7A6B]">OPEX</div>
                <div className="font-semibold">{formatUsd(cumOpex, 2)}</div>
              </div>
            </div>
          </div>
        </section>

        {/* Typographic KPI Ledger Strip */}
        <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-6 py-4 border-y border-[#E2DACD]">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#5C4B3E]">
              Net Revenue
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {formatUsd(cumRev)}
            </div>
            <div className="text-[11px] font-mono text-[#5C4B3E] tabular-nums">
              {formatNumber(reconciliation?.total_orders ?? 0)} completed orders
            </div>
          </div>
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#5C4B3E]">
              Gross Profit
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#235E45]">
              {formatUsd(cumGp)}
            </div>
            <div className="text-[11px] font-mono text-[#5C4B3E] tabular-nums">
              {grossMarginPct.toFixed(1)}% gross margin
            </div>
          </div>
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#5C4B3E]">
              Net Profit (P&amp;L)
            </div>
            <div
              className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                cumNetProfit >= 0 ? "text-[#235E45]" : "text-[#B5382A]"
              }`}
            >
              {formatUsd(cumNetProfit)}
            </div>
            <div className="text-[11px] font-mono text-[#5C4B3E] tabular-nums">
              {netMarginPct.toFixed(1)}% net margin
            </div>
          </div>
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#5C4B3E]">
              OpEx + Waste
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#B5382A]">
              {formatUsd(cumOpex + cumWaste)}
            </div>
            <div className="text-[11px] font-mono text-[#5C4B3E] tabular-nums">
              OpEx {formatUsd(cumOpex)} · Waste {formatUsd(cumWaste)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#5C4B3E]">
              Cash Balance
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {formatUsd(config.cash_balance)}
            </div>
            <div className="text-[11px] font-mono text-[#5C4B3E] tabular-nums">
              Start {formatUsd(config.starting_cash)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#5C4B3E]">
              Customer Health
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {activeCusts} <span className="text-sm font-normal text-[#5C4B3E]">active</span>
            </div>
            <div className="text-[11px] font-mono text-[#B45F24] tabular-nums">
              {churnedCusts} churned
            </div>
          </div>
        </section>

        {/* Tabbed Operational Tables */}
        <section>
          <div className="flex items-center gap-1 border-b border-[#E2DACD] overflow-x-auto whitespace-nowrap -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap">
            {(
              [
                ["orders", `Transactions (${orders.length})`],
                ["inventory", `Inventory & BOM (${ingredients.length})`],
                ["supply_waste", `Supply & Waste (${supplierOrders.length})`],
                ["marketing", `Marketing (${promotions.length})`],
                ["events_opex", `Events & OpEx (${businessEvents.length})`],
                ["customers", `Customers (${activeCusts + churnedCusts})`],
                ["daily", `Daily P&L (${dailyMetrics.length}d)`],
                ...(isAdmin ? ([["team", `Team & Roles (${teamUsers.length})`]] as const) : []),
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-3.5 py-2.5 text-xs font-mono uppercase tracking-wider border-b-2 transition-colors shrink-0 ${
                  tab === key
                    ? "border-[#B45F24] text-[#1C1714] font-semibold"
                    : "border-transparent text-[#5C4B3E] hover:text-[#1C1714]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "orders" && (
            <div className="bg-white border-x border-b border-[#E2DACD] overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2DACD] bg-[#EFECE4]/60 font-mono uppercase text-[#5C4B3E]">
                    <th className="py-3 px-4">Order #</th>
                    <th className="py-3 px-3">Sim Time</th>
                    <th className="py-3 px-3">Customer</th>
                    <th className="py-3 px-3">Src</th>
                    <th className="py-3 px-3">Items</th>
                    <th className="py-3 px-3 text-right">Disc</th>
                    <th className="py-3 px-3 text-right">Net Rev</th>
                    <th className="py-3 px-3 text-right">COGS</th>
                    <th className="py-3 px-3 text-right">GP</th>
                    <th className="py-3 px-4 text-right">Rating</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DACD]">
                  {orders.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-[#5C4B3E]">
                        No transactions yet. Unlock controls and run +1 Day / +7 Days.
                      </td>
                    </tr>
                  ) : (
                    orders.map((ord) => {
                      const itemsText = ord.order_items
                        ?.map((it) => `${it.quantity}× ${it.products?.name ?? "Item"}`)
                        .join(", ");
                      return (
                        <tr key={ord.id} className="hover:bg-[#F7F4EE]/60">
                          <td className="py-2.5 px-4 font-mono font-medium whitespace-nowrap">
                            {ord.order_number}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[#5C4B3E] whitespace-nowrap tabular-nums">
                            D{String(ord.sim_day).padStart(3, "0")} ·{" "}
                            {formatSimHour(ord.sim_hour, ord.sim_timestamp)}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium">{ord.customer_name_snapshot}</div>
                            <div className="text-[11px] font-mono text-[#8C7A6B]">
                              {ord.customers?.segment
                                ? formatSegmentLabel(ord.customers.segment)
                                : "Manual Guest"}{" "}
                              · {ord.channel}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono">
                            <span
                              className={`px-1.5 py-0.5 text-[10px] uppercase border ${
                                ord.order_source === "manual_web"
                                  ? "border-[#B45F24]/40 bg-[#B45F24]/10 text-[#B45F24]"
                                  : "border-[#E2DACD] bg-[#F7F4EE] text-[#5C4B3E]"
                              }`}
                            >
                              {ord.order_source === "manual_web" ? "WEB" : "AUTO"}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 max-w-xs truncate" title={itemsText}>
                            {itemsText}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#B45F24]">
                            {Number(ord.discount_total) > 0 ? `-${formatUsd(ord.discount_total)}` : "—"}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                            {formatUsd(ord.total_amount)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5C4B3E]">
                            {formatUsd(ord.total_cogs, 2)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#235E45]">
                            {formatUsd(ord.gross_profit)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {ord.satisfaction_rating ? `${Number(ord.satisfaction_rating).toFixed(2)}★` : "—"}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === "inventory" && (
            <div className="space-y-6 pt-4">
              <div className="bg-white border border-[#E2DACD] overflow-x-auto">
                <div className="px-4 py-3 border-b border-[#E2DACD] bg-[#EFECE4]/60 flex items-center justify-between">
                  <span className="text-xs font-mono uppercase tracking-wider font-semibold">
                    Live Ingredient Stock &amp; Weighted-Avg Cost Ledger
                  </span>
                  <span className="text-[11px] font-mono text-[#5C4B3E]">
                    Async POs trigger when (stock + in-transit) ≤ Reorder Point
                  </span>
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2DACD] font-mono uppercase text-[#5C4B3E]">
                      <th className="py-2.5 px-4">SKU</th>
                      <th className="py-2.5 px-3">Ingredient</th>
                      <th className="py-2.5 px-3">Supplier</th>
                      <th className="py-2.5 px-3 text-right">WAvg Cost</th>
                      <th className="py-2.5 px-3 text-right">Stock</th>
                      <th className="py-2.5 px-3 text-right">Reorder Pt</th>
                      <th className="py-2.5 px-3 text-right">Spoil/Day</th>
                      <th className="py-2.5 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DACD]">
                    {ingredients.map((ing) => {
                      const stock = Number(ing.current_stock);
                      const critical = stock <= Number(ing.min_stock_level);
                      const low = !critical && stock <= Number(ing.reorder_point);
                      return (
                        <tr key={ing.id} className="hover:bg-[#F7F4EE]/60">
                          <td className="py-2.5 px-4 font-mono text-[#5C4B3E]">{ing.sku}</td>
                          <td className="py-2.5 px-3 font-medium">{ing.name}</td>
                          <td className="py-2.5 px-3 text-[#5C4B3E]">
                            {ing.suppliers?.name ?? "—"}
                            {Number(ing.suppliers?.price_multiplier ?? 1) > 1 && (
                              <span className="ml-1.5 text-[10px] font-mono text-[#B5382A]">
                                (+{Math.round((Number(ing.suppliers!.price_multiplier) - 1) * 100)}%)
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {formatUsd(ing.unit_cost, 4)}/{ing.unit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                            {formatNumber(stock, stock % 1 === 0 ? 0 : 1)} {ing.unit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5C4B3E]">
                            {formatNumber(ing.reorder_point)} {ing.unit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5C4B3E]">
                            {(Number(ing.daily_spoilage_rate) * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-4 font-mono">
                            <span
                              className={`text-[11px] uppercase ${
                                critical
                                  ? "text-[#B5382A] font-semibold"
                                  : low
                                  ? "text-[#B45F24]"
                                  : "text-[#235E45]"
                              }`}
                            >
                              {critical ? "CRITICAL" : low ? "REORDER" : "HEALTHY"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="bg-white border border-[#E2DACD] overflow-x-auto">
                <div className="px-4 py-3 border-b border-[#E2DACD] bg-[#EFECE4]/60 text-xs font-mono uppercase tracking-wider font-semibold">
                  Product Unit Economics (Live BOM COGS)
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2DACD] font-mono uppercase text-[#5C4B3E]">
                      <th className="py-2 px-4">Product</th>
                      <th className="py-2 px-3 text-right">Price</th>
                      <th className="py-2 px-3 text-right">Est. COGS</th>
                      <th className="py-2 px-3 text-right">Margin</th>
                      <th className="py-2 px-4 text-right">Units Ready</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DACD]">
                    {catalog.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 px-4 font-medium">{p.name}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatUsd(p.selling_price)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[#5C4B3E]">
                          {formatUsd(p.estimated_cogs, 4)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[#235E45]">
                          {Number(p.gross_margin_pct).toFixed(1)}%
                        </td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums">
                          {p.max_producible_units}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "supply_waste" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4">
              <div className="lg:col-span-7 bg-white border border-[#E2DACD] overflow-x-auto">
                <div className="px-4 py-3 border-b border-[#E2DACD] bg-[#EFECE4]/60 text-xs font-mono uppercase tracking-wider font-semibold">
                  Supplier Purchase Orders ({supplierOrders.length})
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2DACD] font-mono uppercase text-[#5C4B3E]">
                      <th className="py-2.5 px-4">PO #</th>
                      <th className="py-2.5 px-3">Ingredient</th>
                      <th className="py-2.5 px-3">Supplier</th>
                      <th className="py-2.5 px-3 text-right">Qty</th>
                      <th className="py-2.5 px-3 text-right">Total</th>
                      <th className="py-2.5 px-3">Timeline</th>
                      <th className="py-2.5 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DACD]">
                    {supplierOrders.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-[#5C4B3E]">
                          No supplier POs triggered yet.
                        </td>
                      </tr>
                    ) : (
                      supplierOrders.map((po) => (
                        <tr key={po.id}>
                          <td className="py-2 px-4 font-mono font-medium">{po.po_number}</td>
                          <td className="py-2 px-3">{po.ingredients?.name ?? po.ingredient_id}</td>
                          <td className="py-2 px-3 text-[#5C4B3E]">{po.suppliers?.name ?? "—"}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatNumber(po.quantity)} {po.ingredients?.unit}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatUsd(po.total_cost)}
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px] text-[#5C4B3E]">
                            Ord D{po.ordered_sim_day} →{" "}
                            {po.delivered_sim_day
                              ? `Deliv D${po.delivered_sim_day}`
                              : `Exp D${po.expected_sim_day}`}
                            {po.delay_days > 0 && (
                              <span className="text-[#B5382A] ml-1">(+{po.delay_days}d)</span>
                            )}
                          </td>
                          <td className="py-2 px-4 font-mono uppercase text-[11px]">
                            <span
                              className={
                                po.status === "delivered"
                                  ? "text-[#235E45]"
                                  : po.status === "delayed"
                                  ? "text-[#B5382A] font-semibold"
                                  : "text-[#B45F24]"
                              }
                            >
                              {po.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="lg:col-span-5 bg-white border border-[#E2DACD] overflow-x-auto">
                <div className="px-4 py-3 border-b border-[#E2DACD] bg-[#EFECE4]/60 text-xs font-mono uppercase tracking-wider font-semibold">
                  Perishable Spoilage &amp; Waste Log ({wasteMovements.length})
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2DACD] font-mono uppercase text-[#5C4B3E]">
                      <th className="py-2.5 px-4">Day</th>
                      <th className="py-2.5 px-3">Ingredient</th>
                      <th className="py-2.5 px-3 text-right">Qty Lost</th>
                      <th className="py-2.5 px-4 text-right">Waste Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DACD]">
                    {wasteMovements.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-[#5C4B3E]">
                          No spoilage recorded in recent movements.
                        </td>
                      </tr>
                    ) : (
                      wasteMovements.slice(0, 25).map((m) => (
                        <tr key={m.id}>
                          <td className="py-2 px-4 font-mono">D{String(m.sim_day).padStart(3, "0")}</td>
                          <td className="py-2 px-3">{m.ingredients?.name ?? m.ingredient_id}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-[#B5382A]">
                            {formatNumber(m.quantity_delta, 1)} {m.ingredients?.unit}
                          </td>
                          <td className="py-2 px-4 text-right font-mono tabular-nums">
                            {formatUsd(Math.abs(Number(m.total_cost_impact)), 2)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "marketing" && (
            <div className="bg-white border-x border-b border-[#E2DACD] overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2DACD] bg-[#EFECE4]/60 font-mono uppercase text-[#5C4B3E]">
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-3">Campaign</th>
                    <th className="py-3 px-3">Window</th>
                    <th className="py-3 px-3 text-right">Impr</th>
                    <th className="py-3 px-3 text-right">Redemptions</th>
                    <th className="py-3 px-3 text-right">Discount Cost</th>
                    <th className="py-3 px-3 text-right">Ad Spend</th>
                    <th className="py-3 px-3 text-right">Attr Rev</th>
                    <th className="py-3 px-3 text-right">Incr Rev</th>
                    <th className="py-3 px-4 text-right">Est. ROI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DACD]">
                  {promotions.map((pr) => {
                    const st = promoRollup.get(pr.id) ?? {
                      impressions: 0,
                      redemptions: 0,
                      discount: 0,
                      spend: 0,
                      attrRev: 0,
                      incrRev: 0,
                    };
                    const totalPromoCost = st.spend + st.discount;
                    const roiPct =
                      totalPromoCost > 0 ? ((st.incrRev - totalPromoCost) / totalPromoCost) * 100 : 0;
                    return (
                      <tr key={pr.id} className="hover:bg-[#F7F4EE]/60">
                        <td className="py-3 px-4 font-mono font-semibold">{pr.code}</td>
                        <td className="py-3 px-3">
                          <div className="font-medium">{pr.name}</div>
                          <div className="text-[11px] font-mono text-[#5C4B3E]">
                            {pr.promo_type}
                            {pr.products ? ` · ${pr.products.name}` : ""}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-[#5C4B3E]">
                          D{pr.start_sim_day}–D{pr.end_sim_day}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {formatNumber(st.impressions)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium">
                          {st.redemptions}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#B45F24]">
                          {formatUsd(st.discount)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {formatUsd(st.spend)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {formatUsd(st.attrRev)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium">
                          {formatUsd(st.incrRev)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                            totalPromoCost === 0
                              ? "text-[#8C7A6B]"
                              : roiPct >= 0
                              ? "text-[#235E45]"
                              : "text-[#B5382A]"
                          }`}
                        >
                          {totalPromoCost === 0 ? "—" : `${roiPct.toFixed(1)}%`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {tab === "events_opex" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4">
              <div className="lg:col-span-6 bg-white border border-[#E2DACD] overflow-x-auto">
                <div className="px-4 py-3 border-b border-[#E2DACD] bg-[#EFECE4]/60 text-xs font-mono uppercase tracking-wider font-semibold">
                  Business Events Log ({businessEvents.length})
                </div>
                <div className="divide-y divide-[#E2DACD]">
                  {businessEvents.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[#5C4B3E]">
                      No stochastic business events triggered yet.
                    </div>
                  ) : (
                    businessEvents.map((ev) => (
                      <div key={ev.id} className="p-4 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-[#1C1714]">
                            {ev.title}
                          </span>
                          <span
                            className={`font-mono uppercase text-[10px] px-2 py-0.5 border ${
                              ev.is_active
                                ? "border-[#B45F24] text-[#B45F24] bg-[#B45F24]/10"
                                : "border-[#E2DACD] text-[#8C7A6B]"
                            }`}
                          >
                            {ev.is_active ? "ACTIVE" : "ENDED"} · D{ev.start_sim_day}–D{ev.end_sim_day}
                          </span>
                        </div>
                        <p className="mt-1 text-[#5C4B3E]">{ev.description}</p>
                        <div className="mt-1.5 font-mono text-[10px] text-[#8C7A6B] uppercase">
                          {ev.event_code} · {ev.event_type} · severity: {ev.severity}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="lg:col-span-6 bg-white border border-[#E2DACD] overflow-x-auto">
                <div className="px-4 py-3 border-b border-[#E2DACD] bg-[#EFECE4]/60 text-xs font-mono uppercase tracking-wider font-semibold">
                  Itemized Operating Expenses (Recent {opexList.length})
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2DACD] font-mono uppercase text-[#5C4B3E]">
                      <th className="py-2.5 px-4">Day</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3">Description</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DACD]">
                    {opexList.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-[#5C4B3E]">
                          No operating expenses recorded yet.
                        </td>
                      </tr>
                    ) : (
                      opexList.slice(0, 40).map((ox) => (
                        <tr key={ox.id}>
                          <td className="py-2 px-4 font-mono">D{String(ox.sim_day).padStart(3, "0")}</td>
                          <td className="py-2 px-3 font-mono text-[11px] uppercase text-[#5C4B3E]">
                            {ox.category}
                          </td>
                          <td className="py-2 px-3">{ox.description}</td>
                          <td className="py-2 px-4 text-right font-mono tabular-nums font-medium">
                            {formatUsd(ox.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "customers" && (
            <div className="bg-white border-x border-b border-[#E2DACD] overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2DACD] bg-[#EFECE4]/60 font-mono uppercase text-[#5C4B3E]">
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-3">Customer</th>
                    <th className="py-3 px-3">Segment</th>
                    <th className="py-3 px-3">State</th>
                    <th className="py-3 px-3 text-right">Loyalty</th>
                    <th className="py-3 px-3 text-right">Sat</th>
                    <th className="py-3 px-3 text-right">Churn P</th>
                    <th className="py-3 px-3 text-right">Orders</th>
                    <th className="py-3 px-4 text-right">Total Spent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DACD]">
                  {customers.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F7F4EE]/60">
                      <td className="py-2.5 px-4 font-mono text-[#5C4B3E]">{c.customer_code}</td>
                      <td className="py-2.5 px-3 font-medium">{c.full_name}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        {formatSegmentLabel(c.segment)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        {c.is_churned ? (
                          <span className="text-[#B5382A]">CHURNED (D{c.churned_sim_day})</span>
                        ) : c.reactivated_sim_day ? (
                          <span className="text-[#B45F24]">REACTIVATED</span>
                        ) : (
                          <span className="text-[#235E45]">ACTIVE</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {Number(c.loyalty_score).toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {Number(c.satisfaction_score).toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {(Number(c.churn_probability) * 100).toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                        {c.total_orders}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                        {formatUsd(c.total_spent)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "daily" && (
            <div className="bg-white border-x border-b border-[#E2DACD] overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2DACD] bg-[#EFECE4]/60 font-mono uppercase text-[#5C4B3E]">
                    <th className="py-3 px-4">Day</th>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3 text-right">Orders</th>
                    <th className="py-3 px-3 text-right">Net Rev</th>
                    <th className="py-3 px-3 text-right">Disc</th>
                    <th className="py-3 px-3 text-right">COGS</th>
                    <th className="py-3 px-3 text-right">Gross Profit</th>
                    <th className="py-3 px-3 text-right">Waste</th>
                    <th className="py-3 px-3 text-right">OpEx</th>
                    <th className="py-3 px-3 text-right">Net Profit</th>
                    <th className="py-3 px-4 text-right">End Cash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DACD]">
                  {dailyMetrics.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-10 text-center text-[#5C4B3E]">
                        No simulated days recorded yet.
                      </td>
                    </tr>
                  ) : (
                    [...dailyMetrics].reverse().map((dm) => {
                      const netP = Number(dm.net_profit ?? 0);
                      return (
                        <tr key={dm.sim_day} className="hover:bg-[#F7F4EE]/60">
                          <td className="py-2.5 px-4 font-mono font-medium">
                            D{String(dm.sim_day).padStart(3, "0")}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[#5C4B3E]">{dm.sim_date}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                            {dm.total_orders}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                            {formatUsd(dm.net_revenue)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#B45F24]">
                            {formatUsd(dm.discount_total)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5C4B3E]">
                            {formatUsd(dm.cogs)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {formatUsd(dm.gross_profit)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#B5382A]">
                            {formatUsd(dm.waste_cost)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5C4B3E]">
                            {formatUsd(dm.operating_expenses)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                              netP >= 0 ? "text-[#235E45]" : "text-[#B5382A]"
                            }`}
                          >
                            {formatUsd(netP)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                            {formatUsd(dm.ending_cash_balance)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === "team" && isAdmin && (
            <div className="bg-white border-x border-b border-[#E2DACD] overflow-x-auto">
              <div className="px-4 py-3 border-b border-[#E2DACD] bg-[#F7F4EE]/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#5C4B3E]">
                  Promote registered friends to <strong>Manager</strong> so they can run simulations &amp; decisions (Reset stays Admin-only).
                </span>
                {teamMsg && <span className="font-mono text-[#235E45]">{teamMsg}</span>}
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2DACD] font-mono uppercase text-[#5C4B3E]">
                    <th className="py-3 px-4">Display Name</th>
                    <th className="py-3 px-3">Email</th>
                    <th className="py-3 px-3">Current Role</th>
                    <th className="py-3 px-4 text-right">Change Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {teamUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-[#F7F4EE]/60">
                      <td className="py-2.5 px-4 font-medium text-[#1C1714]">{u.display_name}</td>
                      <td className="py-2.5 px-3 font-mono text-[#5C4B3E]">{u.email}</td>
                      <td className="py-2.5 px-3 font-mono uppercase font-semibold">{u.role}</td>
                      <td className="py-2.5 px-4 text-right">
                        <select
                          aria-label={`Role for ${u.email}`}
                          disabled={roleUpdatingId === u.id}
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                          className="px-2.5 py-1 text-xs font-mono border border-[#E2DACD] bg-white"
                        >
                          <option value="member">member</option>
                          <option value="manager">manager</option>
                          <option value="admin">admin</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
