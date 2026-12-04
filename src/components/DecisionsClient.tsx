"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import { Lock, FastForward, CheckCircle2, AlertCircle, SlidersHorizontal } from "lucide-react";
import { AppShell } from "./AppShell";
import {
  IngredientWithSupplier,
  ManagementDecisionImpactRow,
  ProductCatalogItem,
  PromotionRow,
  SimulationConfig,
} from "@/lib/types";
import { formatSimDate, formatUsd, formatNumber } from "@/lib/format";

interface SupplierOption {
  id: number;
  code: string;
  name: string;
  reliability_score: number;
  base_lead_time_days: number;
  price_multiplier: number;
}

interface DecisionsProps {
  initialData: {
    authenticated: boolean;
    config: SimulationConfig;
    decisions: ManagementDecisionImpactRow[];
    products: ProductCatalogItem[];
    ingredients: IngredientWithSupplier[];
    suppliers: SupplierOption[];
    promotions: PromotionRow[];
  };
}

export function DecisionsClient({ initialData }: DecisionsProps) {
  const [auth, setAuth] = useState(initialData.authenticated);
  const [showUnlock, setShowUnlock] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  const [config, setConfig] = useState(initialData.config);
  const [decisions, setDecisions] = useState(initialData.decisions);
  const [products, setProducts] = useState(initialData.products);
  const [ingredients, setIngredients] = useState(initialData.ingredients);
  const [suppliers, setSuppliers] = useState(initialData.suppliers);
  const [promotions, setPromotions] = useState(initialData.promotions);

  const [panelTab, setPanelTab] = useState<"pricing" | "inventory" | "marketing" | "hours">("pricing");
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  // Form states: Pricing & Catalog
  const [priceProdId, setPriceProdId] = useState(String(initialData.products[0]?.id ?? ""));
  const [newPrice, setNewPrice] = useState(String(initialData.products[0]?.selling_price ?? "5.00"));
  const [priceRationale, setPriceRationale] = useState("");

  const [newSku, setNewSku] = useState("PRD-CLD");
  const [newName, setNewName] = useState("Cold Brew");
  const [newCat, setNewCat] = useState<"coffee" | "non_coffee" | "food">("coffee");
  const [newProdPrice, setNewProdPrice] = useState("4.50");
  const [newProdIng1, setNewProdIng1] = useState(String(initialData.ingredients[0]?.id ?? "1"));
  const [newProdQty1, setNewProdQty1] = useState("22");
  const [newProdIng2, setNewProdIng2] = useState(String(initialData.ingredients.find((i) => i.sku === "ING-CUP")?.id ?? "9"));
  const [newProdQty2, setNewProdQty2] = useState("1");

  // Form states: Inventory Policy
  const [ingId, setIngId] = useState(String(initialData.ingredients[0]?.id ?? ""));
  const [reorderPt, setReorderPt] = useState(String(initialData.ingredients[0]?.reorder_point ?? ""));
  const [reorderQty, setReorderQty] = useState(String(initialData.ingredients[0]?.reorder_quantity ?? ""));
  const [ingSupId, setIngSupId] = useState(String(initialData.ingredients[0]?.supplier_id ?? ""));
  const [invRationale, setInvRationale] = useState("");

  // Form states: Marketing
  const [promoCode, setPromoCode] = useState("WEEKEND10");
  const [promoName, setPromoName] = useState("Weekend 10% Loyalty Push");
  const [promoType, setPromoType] = useState("percent_discount");
  const [promoVal, setPromoVal] = useState("10");
  const [promoMinSpend, setPromoMinSpend] = useState("0");
  const [promoTargetProd, setPromoTargetProd] = useState("");
  const [promoDays, setPromoDays] = useState("7");
  const [promoDailyCost, setPromoDailyCost] = useState("15");
  const [promoBudget, setPromoBudget] = useState("250");

  // Form states: Operating Hours
  const [openHr, setOpenHr] = useState(String(initialData.config.opening_hour));
  const [closeHr, setCloseHr] = useState(String(initialData.config.closing_hour));
  const [hoursRationale, setHoursRationale] = useState("");

  const refreshData = useCallback(async () => {
    const res = await fetch("/api/ops/decisions", { cache: "no-store" });
    if (res.ok) {
      const d = await res.json();
      setConfig(d.config);
      setDecisions(d.decisions);
      setProducts(d.products);
      setIngredients(d.ingredients);
      setSuppliers(d.suppliers);
      setPromotions(d.promotions);
    }
  }, []);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const res = await fetch("/api/ops/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setAuthError(data.error || "Invalid passcode");
      return;
    }
    setAuth(true);
    setPasscode("");
    setShowUnlock(false);
  };

  const submitDecision = async (decision_type: string, payload: Record<string, unknown>, rationale: string) => {
    setBusyMsg("Applying decision...");
    setFeedback(null);
    try {
      const res = await fetch("/api/ops/decisions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision_type, payload, rationale }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (res.status === 401) setAuth(false);
        setFeedback({ type: "err", msg: data.error || "Failed to apply decision" });
        return;
      }
      setFeedback({ type: "ok", msg: data.result?.summary || "Decision logged." });
      await refreshData();
    } finally {
      setBusyMsg(null);
    }
  };

  const advanceDays = async (days: number) => {
    setBusyMsg(`Advancing +${days} day${days > 1 ? "s" : ""}...`);
    setFeedback(null);
    try {
      const res = await fetch("/api/ops/sim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "advance_days", days }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({ type: "err", msg: data.error || "Simulation advance failed" });
        return;
      }
      setFeedback({
        type: "ok",
        msg: `Simulated +${days} days through Day ${data.result.current_sim_day} (+${data.result.orders_created} orders).`,
      });
      await refreshData();
    } finally {
      setBusyMsg(null);
    }
  };

  const selectedIng = ingredients.find((i) => String(i.id) === ingId);

  return (
    <AppShell config={config}>
      <section className="border-b border-[#E2DACD] bg-[#EFECE4]/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="text-xs font-mono uppercase tracking-[0.14em] text-[#5C4B3E]">
                Management Experimentation Lab · {formatSimDate(config.sim_start_date, Number(config.current_sim_day))}
              </div>
              <h1 className="font-serif text-3xl text-[#1C1714] mt-0.5">
                Management Decisions &amp; Causal Impact
              </h1>
              <p className="mt-1 text-sm text-[#5C4B3E]">
                Change prices, reorder policies, promotions, menu items, or operating hours — then advance the simulation to observe real 7-day Before vs. After consequences.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!auth ? (
                <button
                  type="button"
                  onClick={() => setShowUnlock((v) => !v)}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#1C1714] text-[#F7F4EE] text-xs font-mono uppercase tracking-wider hover:bg-[#B45F24]"
                >
                  <Lock className="h-3.5 w-3.5" /> Unlock Decisions
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={!!busyMsg}
                    onClick={() => advanceDays(1)}
                    className="inline-flex items-center gap-1 px-3 py-2 bg-white border border-[#1C1714] text-xs font-mono uppercase hover:bg-[#1C1714] hover:text-white disabled:opacity-50"
                  >
                    <FastForward className="h-3.5 w-3.5" /> +1 Day
                  </button>
                  <button
                    type="button"
                    disabled={!!busyMsg}
                    onClick={() => advanceDays(7)}
                    className="inline-flex items-center gap-1 px-3 py-2 bg-[#1C1714] text-[#F7F4EE] text-xs font-mono uppercase hover:bg-[#B45F24] disabled:opacity-50"
                  >
                    +7 Days (Measure Impact)
                  </button>
                </>
              )}
              <Link
                href="/analytics"
                className="px-3 py-2 border border-[#E2DACD] bg-white text-xs font-mono uppercase text-[#5C4B3E] hover:text-[#1C1714]"
              >
                Analytics →
              </Link>
            </div>
          </div>

          {showUnlock && !auth && (
            <form onSubmit={handleUnlock} className="mt-4 p-4 bg-white border border-[#E2DACD] flex flex-wrap items-center gap-3">
              <span className="text-xs font-mono uppercase text-[#5C4B3E]">Ops Passcode:</span>
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter passcode"
                className="px-3 py-1.5 text-sm border border-[#E2DACD] bg-[#F7F4EE]"
                autoFocus
              />
              <button type="submit" className="px-4 py-1.5 bg-[#1C1714] text-white text-xs font-mono uppercase">
                Authenticate
              </button>
              {authError && <span className="text-xs text-[#B5382A]">{authError}</span>}
            </form>
          )}

          {(busyMsg || feedback) && (
            <div className="mt-3 flex items-center gap-2 text-xs font-mono">
              {busyMsg && <span className="text-[#B45F24]">{busyMsg}</span>}
              {feedback && (
                <span className={`inline-flex items-center gap-1.5 ${feedback.type === "ok" ? "text-[#235E45]" : "text-[#B5382A]"}`}>
                  {feedback.type === "ok" ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
                  {feedback.msg}
                </span>
              )}
            </div>
          )}
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Decision Workbench */}
        <section className="bg-white border border-[#E2DACD]">
          <div className="px-5 py-3.5 border-b border-[#E2DACD] bg-[#EFECE4]/60 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[#B45F24]" />
              <h2 className="font-serif text-lg">Executive Controls</h2>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap max-w-full sm:flex-wrap">
              {(
                [
                  ["pricing", "Pricing & Catalog"],
                  ["inventory", "Inventory & Suppliers"],
                  ["marketing", "Marketing & Budget"],
                  ["hours", "Operating Hours"],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setPanelTab(k)}
                  className={`px-3 py-1 text-xs font-mono uppercase border shrink-0 ${
                    panelTab === k ? "bg-[#1C1714] text-white border-[#1C1714]" : "bg-white text-[#5C4B3E] border-[#E2DACD]"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="p-6">
            {!auth && (
              <div className="mb-4 p-3 border border-[#B45F24]/30 bg-[#B45F24]/5 text-xs font-mono text-[#B45F24]">
                Controls are locked (read-only). Click <strong>Unlock Decisions</strong> above with passcode <code>roast-ops-2026</code> to commit changes.
              </div>
            )}

            {panelTab === "pricing" && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="space-y-4">
                  <h3 className="font-serif text-lg border-b border-[#E2DACD] pb-2">Adjust Price &amp; Product Status</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="sm:col-span-2">
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Product</label>
                      <select
                        value={priceProdId}
                        onChange={(e) => {
                          setPriceProdId(e.target.value);
                          const p = products.find((x) => String(x.id) === e.target.value);
                          if (p) setNewPrice(String(p.selling_price));
                        }}
                        className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE]"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({formatUsd(p.selling_price)} · COGS {formatUsd(p.estimated_cogs, 2)}) {p.is_active ? "" : "[DISCONTINUED]"}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">New Price ($)</label>
                      <input type="number" step="0.05" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE] font-mono" />
                    </div>
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Rationale</label>
                      <input type="text" value={priceRationale} onChange={(e) => setPriceRationale(e.target.value)} placeholder="e.g., margin optimization" className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE]" />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!auth || !!busyMsg}
                      onClick={() => submitDecision("change_price", { product_id: Number(priceProdId), new_price: Number(newPrice) }, priceRationale)}
                      className="px-4 py-2 bg-[#1C1714] text-white text-xs font-mono uppercase disabled:opacity-40"
                    >
                      Apply Price Change
                    </button>
                    {(() => {
                      const p = products.find((x) => String(x.id) === priceProdId);
                      if (!p) return null;
                      return (
                        <button
                          type="button"
                          disabled={!auth || !!busyMsg}
                          onClick={() => submitDecision("toggle_product", { product_id: p.id, is_active: !p.is_active }, priceRationale || "Catalog rationalization")}
                          className="px-4 py-2 border border-[#B5382A] text-[#B5382A] text-xs font-mono uppercase disabled:opacity-40"
                        >
                          {p.is_active ? "Discontinue Product" : "Reactivate Product"}
                        </button>
                      );
                    })()}
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="font-serif text-lg border-b border-[#E2DACD] pb-2">Introduce New Menu Product</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">SKU</label>
                      <input type="text" value={newSku} onChange={(e) => setNewSku(e.target.value)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE] font-mono" />
                    </div>
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Name</label>
                      <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE]" />
                    </div>
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Category</label>
                      <select value={newCat} onChange={(e) => setNewCat(e.target.value as any)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE]">
                        <option value="coffee">Coffee</option>
                        <option value="non_coffee">Non-Coffee</option>
                        <option value="food">Food</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Price ($)</label>
                      <input type="number" step="0.25" value={newProdPrice} onChange={(e) => setNewProdPrice(e.target.value)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE] font-mono" />
                    </div>
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Ingredient 1</label>
                      <select value={newProdIng1} onChange={(e) => setNewProdIng1(e.target.value)} className="w-full px-2 py-2 border border-[#E2DACD] bg-[#F7F4EE]">
                        {ingredients.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Qty 1</label>
                      <input type="number" step="1" value={newProdQty1} onChange={(e) => setNewProdQty1(e.target.value)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE] font-mono" />
                    </div>
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Ingredient 2</label>
                      <select value={newProdIng2} onChange={(e) => setNewProdIng2(e.target.value)} className="w-full px-2 py-2 border border-[#E2DACD] bg-[#F7F4EE]">
                        {ingredients.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Qty 2</label>
                      <input type="number" step="1" value={newProdQty2} onChange={(e) => setNewProdQty2(e.target.value)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE] font-mono" />
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!auth || !!busyMsg}
                    onClick={() =>
                      submitDecision(
                        "introduce_product",
                        {
                          sku: newSku,
                          name: newName,
                          category: newCat,
                          selling_price: Number(newProdPrice),
                          recipes: [
                            { ingredient_id: Number(newProdIng1), quantity_required: Number(newProdQty1) },
                            ...(Number(newProdIng2) !== Number(newProdIng1)
                              ? [{ ingredient_id: Number(newProdIng2), quantity_required: Number(newProdQty2) }]
                              : []),
                          ],
                        },
                        "Menu expansion test"
                      )
                    }
                    className="px-4 py-2 bg-[#1C1714] text-white text-xs font-mono uppercase disabled:opacity-40"
                  >
                    Launch New Product
                  </button>
                </div>
              </div>
            )}

            {panelTab === "inventory" && (
              <div className="max-w-2xl space-y-4">
                <h3 className="font-serif text-lg border-b border-[#E2DACD] pb-2">Adjust Reorder Policy &amp; Supplier Assignment</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="sm:col-span-2">
                    <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Ingredient</label>
                    <select
                      value={ingId}
                      onChange={(e) => {
                        setIngId(e.target.value);
                        const ing = ingredients.find((x) => String(x.id) === e.target.value);
                        if (ing) {
                          setReorderPt(String(ing.reorder_point));
                          setReorderQty(String(ing.reorder_quantity));
                          setIngSupId(String(ing.supplier_id));
                        }
                      }}
                      className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE]"
                    >
                      {ingredients.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} (Stock: {formatNumber(i.current_stock, 1)} {i.unit} · Spoil {(Number(i.daily_spoilage_rate) * 100).toFixed(1)}%/d)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-mono uppercase text-[#5C4B3E] mb-1">
                      Reorder Point ({selectedIng?.unit})
                    </label>
                    <input type="number" value={reorderPt} onChange={(e) => setReorderPt(e.target.value)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE] font-mono" />
                  </div>
                  <div>
                    <label className="block font-mono uppercase text-[#5C4B3E] mb-1">
                      Reorder Quantity ({selectedIng?.unit})
                    </label>
                    <input type="number" value={reorderQty} onChange={(e) => setReorderQty(e.target.value)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE] font-mono" />
                  </div>
                  <div>
                    <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Assigned Supplier</label>
                    <select value={ingSupId} onChange={(e) => setIngSupId(e.target.value)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE]">
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} (Rel {(Number(s.reliability_score) * 100).toFixed(0)}%, Lead {s.base_lead_time_days}d)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Rationale</label>
                    <input type="text" value={invRationale} onChange={(e) => setInvRationale(e.target.value)} placeholder="e.g., reduce spoilage waste" className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE]" />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!auth || !!busyMsg}
                  onClick={() =>
                    submitDecision(
                      "update_inventory_policy",
                      {
                        ingredient_id: Number(ingId),
                        reorder_point: Number(reorderPt),
                        reorder_quantity: Number(reorderQty),
                        supplier_id: Number(ingSupId),
                      },
                      invRationale
                    )
                  }
                  className="px-4 py-2 bg-[#1C1714] text-white text-xs font-mono uppercase disabled:opacity-40"
                >
                  Save Inventory Policy
                </button>
              </div>
            )}

            {panelTab === "marketing" && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="space-y-4">
                  <h3 className="font-serif text-lg border-b border-[#E2DACD] pb-2">Launch New Campaign</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Code</label>
                      <input type="text" value={promoCode} onChange={(e) => setPromoCode(e.target.value)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE] font-mono" />
                    </div>
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Name</label>
                      <input type="text" value={promoName} onChange={(e) => setPromoName(e.target.value)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE]" />
                    </div>
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Type</label>
                      <select value={promoType} onChange={(e) => setPromoType(e.target.value)} className="w-full px-2 py-2 border border-[#E2DACD] bg-[#F7F4EE]">
                        <option value="percent_discount">% Discount</option>
                        <option value="fixed_discount">Fixed $ Off</option>
                        <option value="min_spend_discount">Min Spend $ Off</option>
                        <option value="product_specific">Product Specific</option>
                        <option value="bogo">BOGO</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Discount Value</label>
                      <input type="number" step="0.5" value={promoVal} onChange={(e) => setPromoVal(e.target.value)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE] font-mono" />
                    </div>
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Target Product</label>
                      <select value={promoTargetProd} onChange={(e) => setPromoTargetProd(e.target.value)} className="w-full px-2 py-2 border border-[#E2DACD] bg-[#F7F4EE]">
                        <option value="">Any / Order-wide</option>
                        {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Min Spend ($)</label>
                      <input type="number" value={promoMinSpend} onChange={(e) => setPromoMinSpend(e.target.value)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE] font-mono" />
                    </div>
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Duration (Days)</label>
                      <input type="number" value={promoDays} onChange={(e) => setPromoDays(e.target.value)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE] font-mono" />
                    </div>
                    <div>
                      <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Budget ($) / Daily ($)</label>
                      <div className="flex gap-2">
                        <input type="number" value={promoBudget} onChange={(e) => setPromoBudget(e.target.value)} className="w-1/2 px-2 py-2 border border-[#E2DACD] bg-[#F7F4EE] font-mono" />
                        <input type="number" value={promoDailyCost} onChange={(e) => setPromoDailyCost(e.target.value)} className="w-1/2 px-2 py-2 border border-[#E2DACD] bg-[#F7F4EE] font-mono" />
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!auth || !!busyMsg}
                    onClick={() =>
                      submitDecision(
                        "create_promotion",
                        {
                          code: promoCode,
                          name: promoName,
                          promo_type: promoType,
                          discount_value: Number(promoVal),
                          min_order_amount: Number(promoMinSpend),
                          target_product_id: promoTargetProd,
                          start_sim_day: Number(config.current_sim_day) + 1,
                          end_sim_day: Number(config.current_sim_day) + Math.max(1, Number(promoDays)),
                          daily_marketing_cost: Number(promoDailyCost),
                          budget_allocated: Number(promoBudget),
                        },
                        "New campaign launch"
                      )
                    }
                    className="px-4 py-2 bg-[#1C1714] text-white text-xs font-mono uppercase disabled:opacity-40"
                  >
                    Create Promotion
                  </button>
                </div>

                <div className="space-y-3">
                  <h3 className="font-serif text-lg border-b border-[#E2DACD] pb-2">Manage Existing Campaigns</h3>
                  <div className="divide-y divide-[#E2DACD] border border-[#E2DACD] text-xs">
                    {promotions.map((pr) => (
                      <div key={pr.id} className="p-3 flex items-center justify-between gap-3">
                        <div>
                          <div className="font-mono font-semibold">{pr.code} — {pr.name}</div>
                          <div className="text-[11px] font-mono text-[#5C4B3E]">
                            D{pr.start_sim_day}–D{pr.end_sim_day} · Spent {formatUsd(pr.budget_spent)} / {formatUsd(pr.budget_allocated)}
                          </div>
                        </div>
                        <div className="flex gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={!auth || !!busyMsg}
                            onClick={() =>
                              submitDecision(
                                "update_promotion",
                                { promotion_id: pr.id, budget_allocated: Number(pr.budget_allocated) + 200 },
                                "Increase marketing budget +$200"
                              )
                            }
                            className="px-2.5 py-1 border border-[#1C1714] font-mono text-[11px] uppercase disabled:opacity-40"
                          >
                            +$200 Budget
                          </button>
                          <button
                            type="button"
                            disabled={!auth || !!busyMsg}
                            onClick={() =>
                              submitDecision(
                                "update_promotion",
                                { promotion_id: pr.id, is_active: !pr.is_active },
                                pr.is_active ? "Paused campaign" : "Resumed campaign"
                              )
                            }
                            className="px-2.5 py-1 border border-[#E2DACD] font-mono text-[11px] uppercase disabled:opacity-40"
                          >
                            {pr.is_active ? "Pause" : "Enable"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {panelTab === "hours" && (
              <div className="max-w-lg space-y-4">
                <h3 className="font-serif text-lg border-b border-[#E2DACD] pb-2">Modify Store Operating Hours</h3>
                <p className="text-xs text-[#5C4B3E]">
                  Operating hours directly control hourly traffic capture and scale daily shift labor proportionally (`$110` weekday / `$135` weekend baseline for 13h).
                </p>
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Opening Hour (5–14)</label>
                    <input type="number" min={5} max={14} value={openHr} onChange={(e) => setOpenHr(e.target.value)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE] font-mono" />
                  </div>
                  <div>
                    <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Closing Hour (12–23)</label>
                    <input type="number" min={12} max={23} value={closeHr} onChange={(e) => setCloseHr(e.target.value)} className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE] font-mono" />
                  </div>
                  <div className="col-span-2">
                    <label className="block font-mono uppercase text-[#5C4B3E] mb-1">Rationale</label>
                    <input type="text" value={hoursRationale} onChange={(e) => setHoursRationale(e.target.value)} placeholder="e.g., trim low-traffic evening hours to save labor" className="w-full px-3 py-2 border border-[#E2DACD] bg-[#F7F4EE]" />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!auth || !!busyMsg}
                  onClick={() =>
                    submitDecision(
                      "modify_operating_hours",
                      { opening_hour: Number(openHr), closing_hour: Number(closeHr) },
                      hoursRationale
                    )
                  }
                  className="px-4 py-2 bg-[#1C1714] text-white text-xs font-mono uppercase disabled:opacity-40"
                >
                  Update Operating Hours
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Causal Before vs. After Impact Ledger */}
        <section className="bg-white border border-[#E2DACD] overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-[#E2DACD] bg-[#EFECE4]/60 flex items-center justify-between">
            <div>
              <h2 className="font-serif text-lg">Decision Audit Log &amp; 7-Day Before / After Impact</h2>
              <p className="text-xs text-[#5C4B3E]">
                Derived live from <code>v_decision_impact</code> comparing the 7 days up to each decision vs. up to 7 days after.
              </p>
            </div>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E2DACD] font-mono uppercase text-[#5C4B3E]">
                <th className="py-3 px-4">Day</th>
                <th className="py-3 px-3">Decision &amp; Rationale</th>
                <th className="py-3 px-3 text-right">Window</th>
                <th className="py-3 px-3 text-right">Orders/Day</th>
                <th className="py-3 px-3 text-right">Rev/Day</th>
                <th className="py-3 px-3 text-right">Waste/Day</th>
                <th className="py-3 px-4 text-right">Net Profit/Day</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2DACD]">
              {decisions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#5C4B3E]">
                    No management decisions logged yet. Unlock controls above to run your first business experiment.
                  </td>
                </tr>
              ) : (
                decisions.map((d) => {
                  const hasAfter = Number(d.days_after_observed) > 0;
                  const npDelta = Number(d.after_avg_net_profit) - Number(d.before_avg_net_profit);
                  return (
                    <tr key={d.decision_id} className="hover:bg-[#F7F4EE]/60">
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        D{String(d.decision_sim_day).padStart(3, "0")}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-[#1C1714]">{d.summary}</div>
                        <div className="text-[11px] font-mono text-[#5C4B3E]">
                          {d.decision_type}
                          {d.rationale ? ` · "${d.rationale}"` : ""}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-[#5C4B3E] whitespace-nowrap">
                        {d.days_before_observed}d vs {d.days_after_observed}d
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {Number(d.before_avg_orders).toFixed(1)} →{" "}
                        <strong>{hasAfter ? Number(d.after_avg_orders).toFixed(1) : "—"}</strong>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatUsd(d.before_avg_revenue)} →{" "}
                        <strong>{hasAfter ? formatUsd(d.after_avg_revenue) : "—"}</strong>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatUsd(d.before_avg_waste)} →{" "}
                        <strong>{hasAfter ? formatUsd(d.after_avg_waste) : "—"}</strong>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatUsd(d.before_avg_net_profit)} →{" "}
                        <strong
                          className={
                            !hasAfter
                              ? "text-[#8C7A6B]"
                              : npDelta >= 0
                              ? "text-[#235E45]"
                              : "text-[#B5382A]"
                          }
                        >
                          {hasAfter
                            ? `${formatUsd(d.after_avg_net_profit)} (${npDelta >= 0 ? "+" : ""}${formatUsd(npDelta)})`
                            : "Advance days"}
                        </strong>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </section>
      </div>
    </AppShell>
  );
}
