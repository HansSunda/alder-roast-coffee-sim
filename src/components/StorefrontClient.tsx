"use client";

import { useState, useCallback, useEffect } from "react";
import Link from "next/link";
import { ShoppingBag, Plus, Minus, CheckCircle2, AlertCircle, RefreshCw, LogIn } from "lucide-react";
import { AppShell } from "./AppShell";
import { CafeDigitalTwin } from "./CafeDigitalTwin";
import {
  AccountingReconciliation,
  AuthUserProfile,
  DailyMetricRow,
  ManualOrderVisualSignal,
  ProductCatalogItem,
  SimulationConfig,
  StorefrontLiveFeed,
} from "@/lib/types";
import { formatCategoryLabel, formatSimDate, formatUsd } from "@/lib/format";

interface StorefrontState {
  config: SimulationConfig;
  catalog: ProductCatalogItem[];
  reconciliation: AccountingReconciliation;
  recent_days: DailyMetricRow[];
  active_customers_count: number;
}

interface Receipt {
  order_id?: number;
  order_number: string;
  sim_day: number;
  sim_date: string;
  total_amount: number;
  total_cogs: number;
}

export function StorefrontClient({
  initialState,
  initialFeed,
  initialUser,
}: {
  initialState: StorefrontState;
  initialFeed: StorefrontLiveFeed;
  initialUser: AuthUserProfile | null;
}) {
  const [state, setState] = useState<StorefrontState>(initialState);
  const [liveFeed, setLiveFeed] = useState<StorefrontLiveFeed>(initialFeed);
  const [manualOrderSignal, setManualOrderSignal] = useState<ManualOrderVisualSignal | null>(null);
  const [category, setCategory] = useState<"all" | "coffee" | "non_coffee" | "food">("all");
  const [cart, setCart] = useState<Record<number, number>>({});
  const [customerName, setCustomerName] = useState(initialUser?.display_name || "Walk-In Guest");
  const [channel, setChannel] = useState<"walk_in" | "web_pickup">("web_pickup");
  const [paymentMethod, setPaymentMethod] = useState<"card" | "digital_wallet" | "cash">("card");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const refreshState = useCallback(async () => {
    setRefreshing(true);
    try {
      const [stateRes, feedRes] = await Promise.all([
        fetch("/api/state", { cache: "no-store" }),
        fetch("/api/storefront/live-feed", { cache: "no-store" }),
      ]);
      if (stateRes.ok) {
        const json = await stateRes.json();
        setState(json);
      }
      if (feedRes.ok) {
        const feedJson = await feedRes.json();
        setLiveFeed(feedJson);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (state.config?.status !== "running") return;
    const id = setInterval(() => {
      refreshState();
    }, 15000);
    return () => clearInterval(id);
  }, [state.config?.status, refreshState]);

  const { config, catalog, recent_days, active_customers_count } = state;
  const availableCount = catalog.filter((p) => p.in_stock).length;
  const latestDay = recent_days.find((d) => Number(d.sim_day) === Number(config.current_sim_day)) ?? recent_days[0];

  const filteredCatalog = catalog.filter((p) =>
    category === "all" ? true : p.category === category
  );

  const cartEntries = Object.entries(cart)
    .map(([pidStr, qty]) => {
      const product = catalog.find((p) => p.id === Number(pidStr));
      return product && qty > 0 ? { product, qty } : null;
    })
    .filter((x): x is { product: ProductCatalogItem; qty: number } => x !== null);

  const cartTotal = cartEntries.reduce(
    (sum, item) => sum + Number(item.product.selling_price) * item.qty,
    0
  );

  const updateCart = (product: ProductCatalogItem, delta: number) => {
    setReceipt(null);
    setErrorMsg(null);
    setCart((prev) => {
      const nextQty = (prev[product.id] ?? 0) + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[product.id];
        return copy;
      }
      if (nextQty > product.max_producible_units) {
        return prev;
      }
      return { ...prev, [product.id]: nextQty };
    });
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cartEntries.length === 0) return;
    setSubmitting(true);
    setErrorMsg(null);
    setReceipt(null);

    try {
      const res = await fetch("/api/storefront/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_name: customerName,
          channel,
          payment_method: paymentMethod,
          items: cartEntries.map((c) => ({ product_id: c.product.id, quantity: c.qty })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Unable to complete order.");
        return;
      }
      const submittedName = customerName.trim() || "Walk-In Guest";
      const submittedChannel = channel;
      const submittedItems = cartEntries.map((c) => ({
        product_name: c.product.name,
        category: c.product.category,
        quantity: c.qty,
      }));

      setReceipt(data.order);
      setManualOrderSignal({
        id: Number(data.order?.order_id ?? Date.now()),
        order_number: String(data.order?.order_number ?? "LIVE-ORDER"),
        customer_name: submittedName,
        channel: submittedChannel,
        total_amount: Number(data.order?.total_amount ?? cartTotal),
        total_cogs: Number(data.order?.total_cogs ?? 0),
        items: submittedItems,
      });
      setCart({});
      await refreshState();
    } catch {
      setErrorMsg("Network error submitting order.");
    } finally {
      setSubmitting(false);
    }
  };

  const simDateLabel = formatSimDate(config.sim_start_date, Number(config.current_sim_day));

  return (
    <AppShell config={config} initialUser={initialUser}>
      {/* Editorial Roastery Header + Option A Pixel Digital Twin */}
      <section className="border-b border-[#E2DACD] bg-[#EFECE4]/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-9">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono uppercase tracking-[0.14em] text-[#5C4B3E] mb-2">
                <span>Specialty Coffeehouse &amp; Bakery</span>
                <span>·</span>
                <span>{simDateLabel}</span>
                <span>·</span>
                <span
                  className={
                    state.reconciliation?.is_reconciled ? "text-[#235E45] font-semibold" : "text-[#B5382A]"
                  }
                >
                  {state.reconciliation?.is_reconciled ? "Reconciled ✓" : "Audit Pending"}
                </span>
              </div>
              <h1 className="font-serif text-3xl sm:text-4xl tracking-tight text-[#1C1714] leading-[1.1]">
                Roasted daily, poured to order — powered by a live autonomous storefront.
              </h1>
              <p className="mt-2.5 text-sm text-[#5C4B3E] leading-relaxed">
                Every espresso pulled, pastry bagged, and supplier restock below reflects live PostgreSQL operational records—or place a counter order to see your guest arrive in real time.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 border-t lg:border-t-0 lg:border-l border-[#E2DACD] pt-4 lg:pt-0 lg:pl-7 shrink-0">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#5C4B3E]">
                  Latest Day Rev
                </div>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#1C1714]">
                  {formatUsd(latestDay ? latestDay.net_revenue : 0)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#5C4B3E]">
                  Menu In Stock
                </div>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#1C1714]">
                  {availableCount}/{catalog.length}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#5C4B3E]">
                  Day Orders
                </div>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#1C1714]">
                  {latestDay ? latestDay.total_orders : 0}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#5C4B3E]">
                  Active Patrons
                </div>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#1C1714]">
                  {active_customers_count}
                </div>
              </div>
            </div>
          </div>

          <CafeDigitalTwin
            simDay={Number(config.current_sim_day)}
            simDate={simDateLabel}
            simStatus={config.status}
            catalog={catalog}
            feed={liveFeed}
            manualOrderSignal={manualOrderSignal}
          />
        </div>
      </section>

      {/* Main Content: Menu Ledger + Order Counter */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Menu Catalog */}
          <div className="lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E2DACD]">
              <div className="flex flex-wrap items-center gap-1.5">
                {(["all", "coffee", "non_coffee", "food"] as const).map((cat) => {
                  const active = category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`px-3.5 py-1.5 text-xs font-mono uppercase tracking-wider transition-colors border ${
                        active
                          ? "bg-[#1C1714] text-[#F7F4EE] border-[#1C1714]"
                          : "bg-transparent text-[#5C4B3E] border-[#E2DACD] hover:border-[#5C4B3E]"
                      }`}
                    >
                      {cat === "all" ? "All Items" : formatCategoryLabel(cat)}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={refreshState}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 text-xs font-mono text-[#5C4B3E] hover:text-[#1C1714] transition-colors"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
                Sync Live Stock
              </button>
            </div>

            <div className="divide-y divide-[#E2DACD]">
              {filteredCatalog.map((item) => {
                const inCart = cart[item.id] ?? 0;
                const stockUnits = Number(item.max_producible_units);
                const lowStock = item.in_stock && stockUnits <= 15;

                return (
                  <div
                    key={item.id}
                    className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <h3 className="font-serif text-xl text-[#1C1714]">{item.name}</h3>
                        <span className="text-[11px] font-mono uppercase tracking-wider text-[#5C4B3E]">
                          {formatCategoryLabel(item.category)}
                        </span>
                        {!item.in_stock ? (
                          <span className="text-[11px] font-mono uppercase px-2 py-0.5 bg-[#B5382A]/10 text-[#B5382A] border border-[#B5382A]/30">
                            Out of Stock
                          </span>
                        ) : lowStock ? (
                          <span className="text-[11px] font-mono uppercase px-2 py-0.5 bg-[#B45F24]/10 text-[#B45F24] border border-[#B45F24]/30">
                            {stockUnits} left
                          </span>
                        ) : (
                          <span className="text-[11px] font-mono text-[#235E45]">
                            {stockUnits} available
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-[#5C4B3E] leading-relaxed max-w-xl">
                        {item.description}
                      </p>
                      <div className="mt-2 flex items-center gap-4 text-[11px] font-mono text-[#8C7A6B] tabular-nums">
                        <span>SKU {item.sku}</span>
                        <span>PREP ~{item.prep_time_seconds}s</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-5 shrink-0">
                      <div className="font-mono text-lg font-semibold tabular-nums text-[#1C1714]">
                        {formatUsd(item.selling_price)}
                      </div>

                      {inCart > 0 ? (
                        <div className="flex items-center border border-[#1C1714] bg-white">
                          <button
                            type="button"
                            onClick={() => updateCart(item, -1)}
                            className="p-2 text-[#1C1714] hover:bg-[#EFECE4] transition-colors"
                            aria-label={`Remove ${item.name}`}
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="px-3 font-mono text-sm font-semibold tabular-nums">
                            {inCart}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCart(item, 1)}
                            disabled={inCart >= stockUnits}
                            className="p-2 text-[#1C1714] hover:bg-[#EFECE4] disabled:opacity-40 transition-colors"
                            aria-label={`Add another ${item.name}`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!item.in_stock}
                          onClick={() => updateCart(item, 1)}
                          className="px-4 py-2 text-xs font-mono uppercase tracking-wider border border-[#1C1714] text-[#1C1714] hover:bg-[#1C1714] hover:text-[#F7F4EE] disabled:border-[#E2DACD] disabled:text-[#8C7A6B] disabled:cursor-not-allowed transition-colors"
                        >
                          Add to Order
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Counter Order Tray */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 border border-[#E2DACD] bg-white p-6">
            <div className="flex items-center justify-between pb-4 border-b border-[#E2DACD]">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-[#B45F24]" />
                <h2 className="font-serif text-xl text-[#1C1714]">Counter Ticket</h2>
              </div>
              <span className="text-xs font-mono text-[#5C4B3E] uppercase">
                Day {String(config.current_sim_day).padStart(3, "0")}
              </span>
            </div>

            {receipt && (
              <div className="mt-4 p-4 bg-[#235E45]/10 border border-[#235E45]/30 text-sm">
                <div className="flex items-start gap-2 text-[#235E45] font-medium">
                  <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
                  <div>
                    <div>Order {receipt.order_number} recorded</div>
                    <div className="mt-1 text-xs font-mono tabular-nums text-[#1C1714]">
                      Total {formatUsd(receipt.total_amount)} · Exact COGS {formatUsd(receipt.total_cogs, 4)}
                    </div>
                    <Link
                      href="/ops"
                      className="inline-block mt-2 text-xs font-mono underline text-[#235E45]"
                    >
                      Inspect in Operations Ledger →
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="mt-4 p-3 bg-[#B5382A]/10 border border-[#B5382A]/30 text-xs text-[#B5382A] flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {cartEntries.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm text-[#5C4B3E]">
                  Select items from the menu to place a live manual order against current inventory.
                </p>
                <p className="mt-2 text-xs font-mono text-[#8C7A6B]">
                  Or run the autonomous engine in{" "}
                  <Link href="/ops" className="underline text-[#B45F24]">
                    Operations
                  </Link>
                  .
                </p>
              </div>
            ) : (
              <form onSubmit={handleCheckout} className="mt-4 space-y-4">
                <div className="divide-y divide-[#E2DACD]">
                  {cartEntries.map(({ product, qty }) => (
                    <div key={product.id} className="py-2.5 flex items-center justify-between text-sm">
                      <div>
                        <div className="font-medium text-[#1C1714]">
                          {qty}× {product.name}
                        </div>
                        <div className="text-xs font-mono text-[#8C7A6B]">
                          {formatUsd(product.selling_price)} ea
                        </div>
                      </div>
                      <div className="font-mono font-medium tabular-nums">
                        {formatUsd(Number(product.selling_price) * qty)}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-[#E2DACD] flex items-center justify-between font-mono">
                  <span className="text-xs uppercase tracking-wider text-[#5C4B3E]">Total</span>
                  <span className="text-lg font-semibold tabular-nums">{formatUsd(cartTotal)}</span>
                </div>

                <div className="space-y-3 pt-2">
                  <div>
                    <label className="block text-[11px] font-mono uppercase tracking-wider text-[#5C4B3E] mb-1">
                      Guest Name
                    </label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      maxLength={60}
                      className="w-full px-3 py-2 text-sm bg-[#F7F4EE] border border-[#E2DACD] focus:outline-none focus:border-[#1C1714]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-mono uppercase tracking-wider text-[#5C4B3E] mb-1">
                        Channel
                      </label>
                      <select
                        value={channel}
                        onChange={(e) => setChannel(e.target.value as "walk_in" | "web_pickup")}
                        className="w-full px-2.5 py-2 text-sm bg-[#F7F4EE] border border-[#E2DACD] focus:outline-none focus:border-[#1C1714]"
                      >
                        <option value="web_pickup">Web Pickup</option>
                        <option value="walk_in">Walk-In</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono uppercase tracking-wider text-[#5C4B3E] mb-1">
                        Payment
                      </label>
                      <select
                        value={paymentMethod}
                        onChange={(e) =>
                          setPaymentMethod(e.target.value as "card" | "digital_wallet" | "cash")
                        }
                        className="w-full px-2.5 py-2 text-sm bg-[#F7F4EE] border border-[#E2DACD] focus:outline-none focus:border-[#1C1714]"
                      >
                        <option value="card">Card</option>
                        <option value="digital_wallet">Wallet</option>
                        <option value="cash">Cash</option>
                      </select>
                    </div>
                  </div>
                </div>

                {initialUser ? (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 bg-[#1C1714] text-[#F7F4EE] text-xs font-mono uppercase tracking-[0.14em] hover:bg-[#B45F24] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {submitting ? "Processing Order..." : `Place Live Order · ${formatUsd(cartTotal)}`}
                  </button>
                ) : (
                  <Link
                    href="/login?next=/"
                    className="w-full py-3 bg-[#1C1714] text-[#F7F4EE] text-xs font-mono uppercase tracking-[0.14em] hover:bg-[#B45F24] transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Sign In / Register to Place Order
                  </Link>
                )}
              </form>
            )}
          </aside>
        </div>
      </section>
    </AppShell>
  );
}
