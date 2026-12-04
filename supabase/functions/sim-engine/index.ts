import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";

class Rng {
  private s: number;
  constructor(seed: number) { this.s = (seed >>> 0) || 1; }
  state() { return this.s >>> 0; }
  next() {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + this.next() * (b - a); }
  int(a: number, b: number) { return Math.floor(this.range(a, b + 1)); }
  normal(m = 0, sd = 1) {
    return m + Math.sqrt(-2 * Math.log(Math.max(1e-12, this.next()))) * Math.cos(2 * Math.PI * this.next()) * sd;
  }
  poisson(lam: number) {
    if (lam <= 0) return 0;
    if (lam > 30) return Math.max(0, Math.round(this.normal(lam, Math.sqrt(lam))));
    const L = Math.exp(-lam); let k = 0, p = 1;
    do { k++; p *= this.next(); } while (p > L);
    return k - 1;
  }
  pick<T>(items: T[], w: number[]): T {
    const tot = w.reduce((a, b) => a + Math.max(0, b), 0);
    if (tot <= 0) return items[0];
    let r = this.next() * tot;
    for (let i = 0; i < items.length; i++) {
      const wi = Math.max(0, w[i]);
      if (r < wi) return items[i];
      r -= wi;
    }
    return items[items.length - 1];
  }
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const r4 = (v: number) => Math.round((v + Number.EPSILON) * 10000) / 10000;
const addDays = (d: string, n: number) => { const [y, m, da] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, da + n)).toISOString().slice(0, 10); };
const tsAt = (d: string, h: number, m: number, s: number) => `${d}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}Z`;
const feeRate = (m: string) => m === "card" ? 0.024 : m === "digital_wallet" ? 0.015 : 0;

const FN = ["Avery","Blake","Camila","Declan","Emilia","Finn","Grace","Henry","Isla","Jude","Kira","Landon","Mila","Nolan","Olive","Parker","Quinn","Ruby","Sam","Vera","Wyatt","Zara"];
const LN = ["Adams","Baker","Clark","Davis","Evans","Flores","Garcia","Hall","Irwin","Jenkins","Kim","Lopez","Martin","Nguyen","Ortiz","Perez","Reed","Scott","Torres","Walker","Young","Lane"];
const ALL_HRS = [5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22];
const WKD_W = [0.01,0.03,0.10,0.17,0.15,0.09,0.07,0.11,0.10,0.06,0.05,0.04,0.03,0.02,0.01,0.01,0.005,0.005];
const WKE_W = [0.005,0.015,0.04,0.09,0.15,0.17,0.15,0.12,0.09,0.07,0.05,0.03,0.02,0.01,0.01,0.01,0.005,0.005];

function canMake(pid: number, qty: number, recs: Map<number, any[]>, ings: Map<number, any>) {
  const list = recs.get(pid) ?? [];
  return list.length > 0 && list.every((r) => (ings.get(r.ingredient_id)?.current_stock ?? 0) >= r.quantity_required * qty);
}

function consumeItem(pid: number, qty: number, recs: Map<number, any[]>, ings: Map<number, any>, day: number, ts: string, ordNum: string, movs: any[]) {
  let lineCogs = 0, unitCogs = 0;
  for (const r of recs.get(pid) ?? []) {
    const ing = ings.get(r.ingredient_id);
    const qd = r4(r.quantity_required * qty);
    const ci = r4(qd * ing.unit_cost);
    ing.current_stock = r4(ing.current_stock - qd);
    lineCogs = r4(lineCogs + ci);
    unitCogs = r4(unitCogs + r.quantity_required * ing.unit_cost);
    movs.push({ orderNumber: ordNum, ingredient_id: ing.id, sim_day: day, sim_timestamp: ts, movement_type: "order_consumption", quantity_delta: -qd, unit_cost: r4(ing.unit_cost), total_cost_impact: -ci, balance_after: ing.current_stock, reference_type: "order" });
  }
  return { lineCogs, unitCogs };
}

function makeCust(rng: Rng, idx: number, day: number, date: string, prods: any[]) {
  const seg = rng.pick(["loyal","frequent","occasional","price_sensitive","promo_driven","premium","churn_risk"], [0.14,0.22,0.26,0.14,0.10,0.08,0.06]);
  const cat = rng.pick(["coffee","non_coffee","food"], [0.72,0.18,0.10]);
  const pool = prods.filter((p) => p.category === cat && p.is_active);
  const pref = pool.length ? pool[rng.int(0, pool.length - 1)] : prods[0];
  let ps = rng.range(0.25, 0.65), prs = rng.range(0.25, 0.65), vf = rng.range(0.12, 0.28), loy = rng.range(0.42, 0.65), ch = rng.range(0.04, 0.10);
  if (seg === "loyal") { ps = rng.range(0.15,0.35); vf = rng.range(0.40,0.60); loy = rng.range(0.78,0.94); ch = rng.range(0.01,0.03); }
  else if (seg === "frequent") { vf = rng.range(0.32,0.48); loy = rng.range(0.62,0.80); }
  else if (seg === "price_sensitive") { ps = rng.range(0.70,0.94); prs = rng.range(0.60,0.85); vf = rng.range(0.14,0.26); }
  else if (seg === "promo_driven") { prs = rng.range(0.75,0.96); ps = rng.range(0.55,0.80); vf = rng.range(0.14,0.25); }
  else if (seg === "premium") { ps = rng.range(0.08,0.24); vf = rng.range(0.24,0.40); loy = rng.range(0.60,0.82); }
  else if (seg === "churn_risk") { vf = rng.range(0.06,0.14); loy = rng.range(0.18,0.35); ch = rng.range(0.18,0.32); }
  return {
    customer_code: `CUST-${String(idx).padStart(4,"0")}`, full_name: `${FN[rng.int(0,FN.length-1)]} ${LN[rng.int(0,LN.length-1)]}`,
    segment: seg, acquisition_sim_day: day, acquisition_date: date, preferred_category: cat, preferred_product_id: pref?.id ?? null,
    price_sensitivity: Number(ps.toFixed(3)), promo_sensitivity: Number(prs.toFixed(3)), base_visit_frequency: Number(vf.toFixed(4)),
    preferred_channel: rng.pick(["walk_in","web_pickup","delivery"], [0.58,0.30,0.12]), loyalty_score: Number(loy.toFixed(3)),
    satisfaction_score: seg === "churn_risk" ? 0.62 : 0.83, churn_probability: Number(ch.toFixed(3)),
    is_churned: false, total_orders: 0, total_spent: 0, last_order_sim_day: null,
  };
}

async function advanceDays(sb: SupabaseClient, reqDays: number) {
  const days = clamp(Math.floor(reqDays), 1, 30);
  const [cR, sR, iR, pR, rR, cuR, prR, evR] = await Promise.all([
    sb.from("simulation_config").select("*").eq("id", 1).single(),
    sb.from("suppliers").select("*").order("id"),
    sb.from("ingredients").select("*").order("id"),
    sb.from("products").select("*").order("id"),
    sb.from("product_recipes").select("*"),
    sb.from("customers").select("*").order("id"),
    sb.from("promotions").select("*").order("id"),
    sb.from("business_events").select("*").eq("is_active", true),
  ]);
  if (cR.error || !cR.data) throw new Error(cR.error?.message || "Missing config");
  const cfg = cR.data;
  const rng = new Rng(Number(cfg.rng_state) || Number(cfg.seed));

  const openHr = clamp(Number(cfg.opening_hour ?? 7), 5, 18);
  const closeHr = clamp(Number(cfg.closing_hour ?? 20), openHr + 1, 23);
  const openHoursCount = closeHr - openHr;

  const sups = (sR.data ?? []).map((s: any) => ({ ...s, reliability_score: +s.reliability_score, price_multiplier: +s.price_multiplier }));
  const supMap = new Map<number, any>(sups.map((s: any) => [s.id, s]));
  const ings = (iR.data ?? []).map((r: any) => ({ ...r, unit_cost: +r.unit_cost, base_unit_cost: +r.base_unit_cost, current_stock: +r.current_stock, initial_stock: +r.initial_stock, min_stock_level: +r.min_stock_level, reorder_point: +r.reorder_point, reorder_quantity: +r.reorder_quantity, daily_spoilage_rate: +r.daily_spoilage_rate }));
  const ingMap = new Map<number, any>(ings.map((i: any) => [i.id, i]));
  const prods = (pR.data ?? []).map((p: any) => ({ ...p, selling_price: +p.selling_price, base_popularity: +p.base_popularity, quality_score: +p.quality_score }));
  const activeProds = prods.filter((p: any) => p.is_active);
  const foods = activeProds.filter((p: any) => p.category === "food");
  const drinks = activeProds.filter((p: any) => p.category !== "food");
  const recs = new Map<number, any[]>();
  for (const r of rR.data ?? []) { const l = recs.get(r.product_id) ?? []; l.push({ ...r, quantity_required: +r.quantity_required }); recs.set(r.product_id, l); }
  const custs: any[] = (cuR.data ?? []).map((c: any) => ({ ...c, price_sensitivity: +c.price_sensitivity, promo_sensitivity: +c.promo_sensitivity, base_visit_frequency: +c.base_visit_frequency, loyalty_score: +c.loyalty_score, satisfaction_score: +c.satisfaction_score, churn_probability: +c.churn_probability, total_spent: +c.total_spent }));
  const promos: any[] = (prR.data ?? []).map((p: any) => ({ ...p, discount_value: +p.discount_value, min_order_amount: +p.min_order_amount, daily_marketing_cost: +p.daily_marketing_cost, budget_allocated: +p.budget_allocated, budget_spent: +p.budget_spent }));
  let activeEvents: any[] = evR.data ?? [];

  let nextIdx = custs.reduce((mx, c) => Math.max(mx, parseInt(c.customer_code.replace("CUST-",""), 10) || 0), custs.length) + 1;
  let cash = Number(cfg.cash_balance), totOrders = 0, totRev = 0, day = Number(cfg.current_sim_day), lastDate = addDays(cfg.sim_start_date, day);

  for (let d = 0; d < days; d++) {
    day += 1;
    const date = addDays(cfg.sim_start_date, day); lastDate = date;
    const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
    const wknd = dow === 0 || dow === 6;
    const opexRows: any[] = [];

    const activeHrs: number[] = [], activeWeights: number[] = [];
    let stdWeightSum = 0, activeWeightSum = 0;
    ALL_HRS.forEach((hr, idx) => {
      const w = wknd ? WKE_W[idx] : WKD_W[idx];
      if (hr >= 7 && hr < 20) stdWeightSum += w;
      if (hr >= openHr && hr < closeHr) { activeHrs.push(hr); activeWeights.push(w); activeWeightSum += w; }
    });
    const hoursCapture = clamp(activeWeightSum / Math.max(0.01, stdWeightSum), 0.35, 1.15);

    for (const ev of activeEvents) {
      if (ev.end_sim_day < day) {
        await sb.from("business_events").update({ is_active: false }).eq("id", ev.id);
        if (ev.event_type === "supplier_price_increase" && ev.impact_params?.supplier_id) {
          const sup = supMap.get(Number(ev.impact_params.supplier_id));
          if (sup) { sup.price_multiplier = 1.0; await sb.from("suppliers").update({ price_multiplier: 1.0 }).eq("id", sup.id); }
        }
      }
    }
    activeEvents = activeEvents.filter((ev) => ev.end_sim_day >= day);

    if (day >= 3 && activeEvents.length < 2 && rng.next() < 0.14) {
      const etype = rng.pick(["supplier_price_increase","supplier_delay","demand_spike","competitor_entry","viral_product_trend","equipment_downtime","seasonal_demand"], [0.15,0.16,0.17,0.14,0.16,0.10,0.12]);
      let title = "", desc = "", sev = "medium", dur = 5, params: any = {};
      if (etype === "supplier_price_increase") {
        const sup = sups[rng.int(0, sups.length - 1)]; sup.price_multiplier = 1.22;
        await sb.from("suppliers").update({ price_multiplier: 1.22 }).eq("id", sup.id);
        title = `${sup.name} Wholesale Price Hike (+22%)`; desc = "Commodity cost pressure raised incoming PO unit costs by 22%.";
        sev = "high"; dur = rng.int(6, 9); params = { supplier_id: sup.id, price_multiplier: 1.22 };
      } else if (etype === "supplier_delay") {
        title = "Regional Freight Bottleneck"; desc = "Incoming supplier shipments face heightened transit delay risk.";
        sev = "medium"; dur = rng.int(4, 6); params = { reliability_penalty: 0.35 };
      } else if (etype === "demand_spike") {
        title = "Neighborhood Street Market"; desc = "Nearby street foot traffic surges demand +26%.";
        sev = "medium"; dur = rng.int(3, 5); params = { demand_mult: 1.26 };
      } else if (etype === "competitor_entry") {
        title = "New Drive-Thru Competitor Promo"; desc = "Nearby rival opening pull reduces baseline foot traffic by 16%.";
        sev = "high"; dur = rng.int(6, 10); params = { demand_mult: 0.84 };
      } else if (etype === "viral_product_trend") {
        const vp = activeProds[rng.int(0, activeProds.length - 1)];
        title = `Local Buzz: ${vp.name}`; desc = `Social word-of-mouth doubles customer affinity for ${vp.name}.`;
        sev = "medium"; dur = rng.int(4, 7); params = { product_id: vp.id, boost: 2.4 };
      } else if (etype === "equipment_downtime") {
        title = "Espresso Boiler Calibration"; desc = "Grouphead service slows bar throughput (+90s wait) and adds $140 repair cost.";
        sev = "high"; dur = rng.int(2, 3); params = { wait_penalty_sec: 90 };
        opexRows.push({ sim_day: day, sim_date: date, category: "equipment_maintenance", description: "Emergency espresso boiler & grinder repair", amount: 140.00, reference_type: "business_event" });
      } else {
        title = "Crisp Roast Weather"; desc = "Cool morning weather nudges warm beverage demand +14%.";
        sev = "low"; dur = rng.int(5, 8); params = { demand_mult: 1.14 };
      }
      const evIns = await sb.from("business_events").insert({ event_code: `EVT-D${String(day).padStart(3,"0")}`, event_type: etype, title, description: desc, start_sim_day: day, end_sim_day: day + dur - 1, severity: sev, impact_params: params, is_active: true }).select("*").single();
      if (evIns.data) activeEvents.push(evIns.data);
    }

    let deliveredPoCash = 0;
    const { data: duePos } = await sb.from("supplier_orders").select("*").in("status", ["pending","delayed"]).lte("expected_sim_day", day);
    const delayPenalty = activeEvents.some((e) => e.event_type === "supplier_delay") ? 0.35 : 0;
    const delivMovs: any[] = [];
    for (const po of duePos ?? []) {
      const sup = supMap.get(po.supplier_id), ing = ingMap.get(po.ingredient_id);
      const effRel = clamp((sup?.reliability_score ?? 0.9) - delayPenalty, 0.25, 0.98);
      if (rng.next() > effRel && po.delay_days < 3) {
        const addD = rng.int(1, 2);
        await sb.from("supplier_orders").update({ status: "delayed", expected_sim_day: po.expected_sim_day + addD, delay_days: po.delay_days + addD }).eq("id", po.id);
      } else if (ing) {
        const oldStock = ing.current_stock, poQty = +po.quantity, poCost = +po.unit_cost;
        const newCost = oldStock + poQty > 0 ? r4((oldStock * ing.unit_cost + poQty * poCost) / (oldStock + poQty)) : poCost;
        ing.current_stock = r4(oldStock + poQty);
        ing.unit_cost = newCost;
        deliveredPoCash = r2(deliveredPoCash + +po.total_cost);
        delivMovs.push({ ingredient_id: ing.id, sim_day: day, sim_timestamp: tsAt(date, Math.max(5, openHr - 1), 30, 0), movement_type: "supplier_restock", quantity_delta: poQty, unit_cost: poCost, total_cost_impact: r4(poQty * poCost), balance_after: ing.current_stock, reference_type: "supplier_order", reference_id: po.id });
        await sb.from("supplier_orders").update({ status: "delivered", delivered_sim_day: day }).eq("id", po.id);
      }
    }
    if (delivMovs.length) await sb.from("inventory_movements").insert(delivMovs);

    const dayPromos = promos.filter((p) => p.is_active && day >= p.start_sim_day && day <= p.end_sim_day && p.budget_spent < p.budget_allocated);
    let evtDemMult = 1.0, extraWaitSec = 0;
    const prodBoostMap = new Map<number, number>();
    for (const ev of activeEvents) {
      if (ev.impact_params?.demand_mult) evtDemMult *= Number(ev.impact_params.demand_mult);
      if (ev.impact_params?.wait_penalty_sec) extraWaitSec += Number(ev.impact_params.wait_penalty_sec);
      if (ev.impact_params?.product_id && ev.impact_params?.boost) prodBoostMap.set(Number(ev.impact_params.product_id), Number(ev.impact_params.boost));
    }
    const promoLift = dayPromos.length ? 1.08 : 1.0;
    const seasonFactor = 1 + 0.08 * Math.sin((day / 365) * 2 * Math.PI);
    const demMult = Number(((wknd ? 1.16 : dow === 5 ? 1.08 : dow === 1 ? 0.94 : 1.0) * clamp(rng.normal(1, 0.1), 0.8, 1.24) * evtDemMult * promoLift * hoursCapture * seasonFactor).toFixed(3));

    const nc = clamp(rng.poisson(3.4 * demMult), 1, 9);
    const newBatch = Array.from({ length: nc }, () => makeCust(rng, nextIdx++, day, date, activeProds));
    let insNew: any[] = [];
    if (newBatch.length) {
      const ir = await sb.from("customers").insert(newBatch).select("*");
      if (ir.error) throw new Error(ir.error.message);
      insNew = (ir.data ?? []).map((c: any) => ({ ...c, price_sensitivity: +c.price_sensitivity, promo_sensitivity: +c.promo_sensitivity, base_visit_frequency: +c.base_visit_frequency, loyalty_score: +c.loyalty_score, satisfaction_score: +c.satisfaction_score, churn_probability: +c.churn_probability, total_spent: +c.total_spent }));
      custs.push(...insNew);
      await sb.from("customer_events").insert(insNew.map((c) => ({ customer_id: c.id, sim_day: day, sim_timestamp: tsAt(date, openHr, rng.int(0,55), rng.int(0,59)), event_type: "acquired", metadata: { segment: c.segment, source: "organic_simulation" } })));
    }

    const reactivatedIds = new Set<number>(), lifecycleRows: any[] = [], newIds = new Set(insNew.map((c) => c.id)), visits: any[] = [];
    for (const c of custs) {
      if (c.is_churned) {
        if (dayPromos.length && c.promo_sensitivity >= 0.60 && rng.next() < 0.14) {
          c.is_churned = false; c.reactivated_sim_day = day; c.satisfaction_score = Math.max(c.satisfaction_score, 0.72);
          reactivatedIds.add(c.id); visits.push(c);
          lifecycleRows.push({ customer_id: c.id, sim_day: day, sim_timestamp: tsAt(date, openHr, 15, 0), lifecycle_event: "reactivated", metadata: { promo_code: dayPromos[0].code } });
        }
        continue;
      }
      if (newIds.has(c.id)) { visits.push(c); continue; }
      const pPull = dayPromos.length ? 1 + 0.30 * c.promo_sensitivity : 1;
      const prob = clamp(c.base_visit_frequency * (0.55 + 0.85 * c.loyalty_score) * (0.5 + 0.65 * c.satisfaction_score) * demMult * pPull, 0.01, 0.90);
      if (rng.next() < prob) visits.push(c);
    }

    const sched = visits.map((c) => ({ c, h: rng.pick(activeHrs, activeWeights), m: rng.int(0,59), s: rng.int(0,59) })).sort((a,b) => (a.h*3600+a.m*60+a.s)-(b.h*3600+b.m*60+b.s));
    const hLoad = new Map<number, number>(), dOrders: any[] = [], pItems: any[] = [], pPays: any[] = [], pMovs: any[] = [], pEvts: any[] = [], pRedemps: any[] = [], modC = new Set<number>();
    const promoStats = new Map<number, { redemptions: number; discount: number; attrRev: number; incrRev: number }>();
    for (const pr of dayPromos) promoStats.set(pr.id, { redemptions: 0, discount: 0, attrRev: 0, incrRev: 0 });
    let sw = 0, pw = 0, ret = 0, seq = 0, dayPayFees = 0;

    for (const { c, h, m, s } of sched) {
      if (activeProds.length === 0) break;
      const ts = tsAt(date, h, m, s);
      const drinkPool = drinks.length ? drinks : activeProds;
      const pool = c.preferred_category === "food" && rng.next() < 0.45 ? activeProds : drinkPool;
      const w = pool.map((p: any) => Math.max(0.01, p.base_popularity * (p.category === c.preferred_category ? 1.85 : 1) * (c.preferred_product_id === p.id ? 2.4 : 1) * (prodBoostMap.get(p.id) ?? 1) * Math.exp(-c.price_sensitivity * Math.max(0, (p.selling_price - 4) * 0.25))));
      let chosen = rng.pick(pool, w);

      const wtp = (9.2 - c.price_sensitivity * 4.6) * (dayPromos.length ? 1 + 0.25 * c.promo_sensitivity : 1);
      if (chosen.selling_price > wtp && rng.next() < c.price_sensitivity * 0.48) {
        pw++; pEvts.push({ customer_id: c.id, sim_day: day, sim_timestamp: ts, event_type: "visit_price_walkaway", product_id: chosen.id, metadata: { selling_price: chosen.selling_price, wtp_limit: r2(wtp) } });
        continue;
      }

      let sub = false;
      if (!canMake(chosen.id, 1, recs, ingMap)) {
        const subs = activeProds.filter((p: any) => p.id !== chosen.id && p.category === chosen.category && canMake(p.id, 1, recs, ingMap));
        if (subs.length && rng.next() < 0.6) { chosen = subs[rng.int(0, subs.length - 1)]; sub = true; }
        else {
          sw++; c.satisfaction_score = Number(clamp(c.satisfaction_score - 0.08, 0.2, 0.99).toFixed(3)); modC.add(c.id);
          pEvts.push({ customer_id: c.id, sim_day: day, sim_timestamp: ts, event_type: "visit_stockout_walkaway", product_id: chosen.id, metadata: { product_name: chosen.name } });
          continue;
        }
      }

      const basket: any[] = [{ p: chosen, qty: (c.segment === "premium" || c.segment === "loyal") && rng.next() < 0.14 && canMake(chosen.id, 2, recs, ingMap) ? 2 : 1, disc: 0 }];
      const fp = chosen.category !== "food" ? (h >= 11 && h <= 13 ? 0.36 : wknd ? 0.34 : 0.22) * (c.segment === "premium" ? 1.25 : 1) : 0;
      if (rng.next() < fp && foods.length) {
        const af = foods.filter((f: any) => canMake(f.id, 1, recs, ingMap));
        if (af.length) basket.push({ p: rng.pick(af, af.map((f: any) => f.base_popularity)), qty: 1, disc: 0 });
      }

      let appliedPromo: any = null, ordDisc = 0, bogoBonus = false;
      const baseGross = r2(basket.reduce((acc, it) => acc + it.p.selling_price * it.qty, 0));
      if (dayPromos.length && rng.next() < 0.45 + 0.45 * c.promo_sensitivity) {
        let bestD = 0, bestP: any = null, bestTargetIdx = -1;
        for (const pr of dayPromos) {
          let cand = 0, tIdx = -1;
          if (pr.promo_type === "percent_discount") cand = r2(baseGross * (pr.discount_value / 100));
          else if (pr.promo_type === "fixed_discount") cand = Math.min(baseGross, pr.discount_value);
          else if (pr.promo_type === "min_spend_discount" && baseGross >= pr.min_order_amount) cand = Math.min(baseGross, pr.discount_value);
          else if (pr.promo_type === "product_specific") {
            tIdx = basket.findIndex((it) => it.p.id === pr.target_product_id);
            if (tIdx >= 0) cand = Math.min(r2(basket[tIdx].p.selling_price * basket[tIdx].qty), r2(pr.discount_value * basket[tIdx].qty));
          } else if (pr.promo_type === "bogo") {
            tIdx = basket.findIndex((it) => it.p.id === pr.target_product_id);
            if (tIdx >= 0 && canMake(basket[tIdx].p.id, basket[tIdx].qty + 1, recs, ingMap)) cand = r2(basket[tIdx].p.selling_price);
          }
          if (cand > bestD) { bestD = cand; bestP = pr; bestTargetIdx = tIdx; }
        }
        if (bestP && bestD > 0) {
          appliedPromo = bestP; ordDisc = bestD;
          if (bestP.promo_type === "bogo" && bestTargetIdx >= 0) {
            basket[bestTargetIdx].qty += 1; basket[bestTargetIdx].disc = bestD; bogoBonus = true;
          } else if (bestP.promo_type === "product_specific" && bestTargetIdx >= 0) {
            basket[bestTargetIdx].disc = bestD;
          } else {
            let rem = ordDisc;
            for (let i = 0; i < basket.length; i++) {
              const lg = r2(basket[i].p.selling_price * basket[i].qty);
              const dShare = i === basket.length - 1 ? r2(rem) : r2(ordDisc * (lg / baseGross));
              basket[i].disc = Math.min(lg, Math.max(0, dShare));
              rem = r2(rem - basket[i].disc);
            }
          }
        }
      }

      seq++;
      const ordNum = `ORD-D${String(day).padStart(3,"0")}-${String(seq).padStart(4,"0")}`;
      let oSub = 0, oDisc = 0, oCogs = 0, oPrep = 0;
      for (const it of basket) {
        const lg = r2(it.p.selling_price * it.qty), ld = r2(it.disc), lr = r2(lg - ld);
        const { lineCogs, unitCogs } = consumeItem(it.p.id, it.qty, recs, ingMap, day, ts, ordNum, pMovs);
        oSub = r2(oSub + lg); oDisc = r2(oDisc + ld); oCogs = r4(oCogs + lineCogs); oPrep += it.p.prep_time_seconds * it.qty;
        pItems.push({ orderNumber: ordNum, product_id: it.p.id, quantity: it.qty, unit_price: r2(it.p.selling_price), unit_cogs: unitCogs, discount_amount: ld, line_revenue: lr, line_cogs: lineCogs, line_gross_profit: r4(lr - lineCogs) });
      }

      const oTot = r2(oSub - oDisc), oGp = r4(oTot - oCogs);
      const hl = (hLoad.get(h) ?? 0) + 1; hLoad.set(h, hl);
      const waitSec = Math.round(oPrep + hl * rng.range(8, 16) + extraWaitSec);
      const sat = Number(clamp(3.55 + chosen.quality_score * 1.35 + (appliedPromo ? 0.15 : 0) - (waitSec > 240 ? Math.min(0.90, (waitSec - 240) / 280) : 0) - (sub ? 0.45 : 0) + rng.normal(0, 0.24), 1, 5).toFixed(2));
      const pm = rng.pick(["card","digital_wallet","cash"], [0.58,0.28,0.14]);
      const fee = r4(oTot * feeRate(pm));

      dOrders.push({ order_number: ordNum, sim_day: day, sim_date: date, sim_timestamp: ts, sim_hour: h, customer_id: c.id, customer_name_snapshot: c.full_name, channel: c.preferred_channel, order_source: "autonomous", status: "completed", promotion_id: appliedPromo?.id ?? null, subtotal: oSub, discount_total: oDisc, tax_total: 0, total_amount: oTot, total_cogs: oCogs, gross_profit: oGp, wait_time_seconds: waitSec, satisfaction_rating: sat });
      pPays.push({ orderNumber: ordNum, payment_method: pm, amount: oTot, processing_fee: fee, status: "captured", paid_at_sim_timestamp: ts });
      pEvts.push({ orderNumber: ordNum, customer_id: c.id, sim_day: day, sim_timestamp: ts, event_type: "visit_converted", product_id: chosen.id, metadata: { basket_items: basket.length, substituted: sub, promo_code: appliedPromo?.code ?? null } });

      if (appliedPromo) {
        const isIncr = reactivatedIds.has(c.id) || c.promo_sensitivity >= 0.65 || bogoBonus;
        pRedemps.push({ orderNumber: ordNum, promotion_id: appliedPromo.id, customer_id: c.id, sim_day: day, sim_timestamp: ts, discount_amount: oDisc, order_revenue: oTot, is_incremental: isIncr });
        const ps = promoStats.get(appliedPromo.id)!;
        ps.redemptions++; ps.discount = r2(ps.discount + oDisc); ps.attrRev = r2(ps.attrRev + oTot);
        if (isIncr) ps.incrRev = r2(ps.incrRev + oTot);
      }

      if (!newIds.has(c.id)) ret++;
      c.total_orders++; c.total_spent = r2(c.total_spent + oTot); c.last_order_sim_day = day;
      c.satisfaction_score = Number(clamp(c.satisfaction_score * 0.72 + (sat / 5) * 0.28, 0.2, 0.99).toFixed(3));
      c.loyalty_score = Number(clamp(c.loyalty_score + (sat >= 4.0 ? 0.025 : -0.04), 0.05, 0.99).toFixed(3));
      c.churn_probability = Number(clamp(c.churn_probability + (sat >= 4.0 ? -0.008 : 0.025), 0.005, 0.65).toFixed(3));
      modC.add(c.id);
      dayPayFees += fee; totOrders++; totRev = r2(totRev + oTot);
    }

    if (dOrders.length) {
      const oi = await sb.from("orders").insert(dOrders).select("id, order_number");
      if (oi.error) throw new Error(oi.error.message);
      const idMap = new Map((oi.data as any[]).map((x) => [x.order_number, x.id]));
      const ops: Promise<any>[] = [
        sb.from("order_items").insert(pItems.map(({ orderNumber, ...x }) => ({ order_id: idMap.get(orderNumber), ...x }))),
        sb.from("payments").insert(pPays.map(({ orderNumber, ...x }) => ({ order_id: idMap.get(orderNumber), ...x }))),
        sb.from("inventory_movements").insert(pMovs.map(({ orderNumber, ...x }) => ({ reference_id: idMap.get(orderNumber), ...x }))),
        sb.from("customer_events").insert(pEvts.map(({ orderNumber, ...x }) => ({ order_id: orderNumber ? idMap.get(orderNumber) : null, ...x }))),
      ];
      if (pRedemps.length) ops.push(sb.from("promotion_redemptions").insert(pRedemps.map(({ orderNumber, ...x }) => ({ order_id: idMap.get(orderNumber), ...x }))));
      const resArr = await Promise.all(ops);
      for (const r of resArr) if (r.error) throw new Error(r.error.message);
    } else if (pEvts.length) {
      await sb.from("customer_events").insert(pEvts.map(({ orderNumber: _o, ...x }) => ({ order_id: null, ...x })));
    }

    const spoilMovs: any[] = [];
    for (const ing of ings) {
      if (ing.daily_spoilage_rate > 0 && ing.current_stock > 0) {
        const overMult = ing.current_stock > ing.initial_stock * 0.85 ? 1.35 : 1.0;
        const rawSp = ing.current_stock * ing.daily_spoilage_rate * overMult * rng.range(0.75, 1.25);
        const spoiled = ing.unit === "pcs" ? Math.min(Math.floor(ing.current_stock), Math.floor(rawSp)) : Math.min(ing.current_stock, r4(rawSp));
        if (spoiled > 0) {
          ing.current_stock = r4(ing.current_stock - spoiled);
          spoilMovs.push({ ingredient_id: ing.id, sim_day: day, sim_timestamp: tsAt(date, closeHr, 20, 0), movement_type: "spoilage_waste", quantity_delta: -spoiled, unit_cost: r4(ing.unit_cost), total_cost_impact: -r4(spoiled * ing.unit_cost), balance_after: ing.current_stock, reference_type: "spoilage" });
        }
      }
    }
    if (spoilMovs.length) await sb.from("inventory_movements").insert(spoilMovs);

    const { data: openPos } = await sb.from("supplier_orders").select("ingredient_id, quantity").in("status", ["pending","delayed"]);
    const inTransit = new Map<number, number>();
    for (const p of openPos ?? []) inTransit.set(p.ingredient_id, (inTransit.get(p.ingredient_id) ?? 0) + +p.quantity);
    const newPos: any[] = []; let poSeq = 0;
    for (const ing of ings) {
      if (ing.current_stock + (inTransit.get(ing.id) ?? 0) <= ing.reorder_point) {
        const sup = supMap.get(ing.supplier_id), uCost = r4(ing.base_unit_cost * (sup?.price_multiplier ?? 1)), lead = Number(sup?.base_lead_time_days ?? 1);
        poSeq++;
        newPos.push({ po_number: `PO-D${String(day).padStart(3,"0")}-${String(poSeq).padStart(2,"0")}`, supplier_id: ing.supplier_id, ingredient_id: ing.id, ordered_sim_day: day, expected_sim_day: day + lead, quantity: r4(ing.reorder_quantity), unit_cost: uCost, total_cost: r2(ing.reorder_quantity * uCost), status: "pending" });
      }
    }
    if (newPos.length) await sb.from("supplier_orders").insert(newPos);

    let churnedToday = 0;
    for (const c of custs) {
      if (c.is_churned) continue;
      const lastD = c.last_order_sim_day ?? c.acquisition_sim_day;
      if (day - lastD >= 8) {
        const risk = clamp(c.churn_probability * (1.25 - c.satisfaction_score) * 0.32, 0.002, 0.25);
        if (rng.next() < risk) {
          c.is_churned = true; c.churned_sim_day = day; churnedToday++; modC.add(c.id);
          lifecycleRows.push({ customer_id: c.id, sim_day: day, sim_timestamp: tsAt(date, 21, 0, 0), lifecycle_event: "churned", metadata: { days_inactive: day - lastD } });
        }
      }
    }
    if (lifecycleRows.length) await sb.from("customer_lifecycle_events").insert(lifecycleRows);
    if (modC.size) {
      await Promise.all(Array.from(modC).map((cid) => {
        const c = custs.find((x) => x.id === cid)!;
        return sb.from("customers").update({ total_orders: c.total_orders, total_spent: c.total_spent, last_order_sim_day: c.last_order_sim_day, satisfaction_score: c.satisfaction_score, loyalty_score: c.loyalty_score, churn_probability: c.churn_probability, is_churned: c.is_churned, churned_sim_day: c.churned_sim_day ?? null, reactivated_sim_day: c.reactivated_sim_day ?? null }).eq("id", cid);
      }));
    }
    await Promise.all(ings.map((ing: any) => sb.from("ingredients").update({ current_stock: ing.current_stock, unit_cost: ing.unit_cost }).eq("id", ing.id)));

    const promoDailyRows: any[] = [];
    for (const pr of dayPromos) {
      const ps = promoStats.get(pr.id)!, impr = Math.round(visits.length * rng.range(1.8, 3.2) + 45);
      const mktCost = r2(Math.min(pr.daily_marketing_cost, pr.budget_allocated - pr.budget_spent));
      pr.budget_spent = r2(pr.budget_spent + mktCost);
      promoDailyRows.push({ promotion_id: pr.id, sim_day: day, impressions: impr, redemptions: ps.redemptions, discount_cost: ps.discount, marketing_spend: mktCost, attributed_revenue: ps.attrRev, incremental_revenue: ps.incrRev });
      if (mktCost > 0) opexRows.push({ sim_day: day, sim_date: date, category: "marketing", description: `Campaign ${pr.code}: ${pr.name}`, amount: mktCost, reference_type: "promotion", reference_id: pr.id });
      await sb.from("promotions").update({ budget_spent: pr.budget_spent }).eq("id", pr.id);
    }
    if (promoDailyRows.length) await sb.from("promotion_daily_stats").upsert(promoDailyRows);

    const laborCost = r2((wknd ? 135.0 : 110.0) * (openHoursCount / 13));
    opexRows.push(
      { sim_day: day, sim_date: date, category: "rent", description: "Daily roastery & cafe space lease", amount: 75.00, reference_type: "daily_fixed" },
      { sim_day: day, sim_date: date, category: "labor", description: `${openHoursCount}h barista & kitchen shift payroll`, amount: laborCost, reference_type: "daily_payroll" },
      { sim_day: day, sim_date: date, category: "utilities", description: "Power, water filtration & refrigeration", amount: 18.00, reference_type: "daily_fixed" }
    );
    const feeExpense = r2(dayPayFees);
    if (feeExpense > 0) opexRows.push({ sim_day: day, sim_date: date, category: "payment_fees", description: "Card & digital wallet processing fees", amount: feeExpense, reference_type: "payments" });
    await sb.from("operating_expenses").insert(opexRows);

    const dayOpexTotal = r2(opexRows.reduce((s, r) => s + Number(r.amount), 0));
    const dayNetRev = r2(dOrders.reduce((s, o) => s + Number(o.total_amount), 0));
    cash = r2(cash + dayNetRev - dayOpexTotal - deliveredPoCash);

    await sb.rpc("sim_reconcile_day", { p_sim_day: day, p_sim_date: date, p_stockout_walkaways: sw, p_price_walkaways: pw, p_new_customers: insNew.length, p_returning_customers: ret, p_churned_customers: churnedToday, p_demand_mult: demMult, p_ending_cash: cash });
  }

  await sb.rpc("sim_sync_availability");
  await sb.from("simulation_config").update({ current_sim_day: day, rng_state: rng.state(), cash_balance: cash, last_real_tick_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", 1);
  return { days_simulated: days, current_sim_day: day, sim_date: lastDate, orders_created: totOrders, revenue_added: totRev, cash_balance: cash };
}

async function placeManualOrder(sb: SupabaseClient, p: any) {
  if (!p.items?.length) throw new Error("Order must include at least one item.");
  const [cR, iR, pR, rR] = await Promise.all([sb.from("simulation_config").select("*").eq("id", 1).single(), sb.from("ingredients").select("*").order("id"), sb.from("products").select("*").order("id"), sb.from("product_recipes").select("*")]);
  const cfg = cR.data; if (!cfg) throw new Error("Missing config");
  const ings = (iR.data ?? []).map((r: any) => ({ ...r, unit_cost: +r.unit_cost, current_stock: +r.current_stock }));
  const ingMap = new Map<number, any>(ings.map((i: any) => [i.id, i]));
  const prods = (pR.data ?? []).map((x: any) => ({ ...x, selling_price: +x.selling_price }));
  const prodMap = new Map<number, any>(prods.map((x: any) => [x.id, x]));
  const recs = new Map<number, any[]>();
  for (const r of rR.data ?? []) { const l = recs.get(r.product_id) ?? []; l.push({ ...r, quantity_required: +r.quantity_required }); recs.set(r.product_id, l); }

  const reqIng = new Map<number, number>();
  for (const it of p.items) {
    const qty = Math.floor(Number(it.quantity));
    if (qty <= 0 || qty > 20) throw new Error("Invalid item quantity.");
    const pr = prodMap.get(it.product_id);
    if (!pr || !pr.is_active) throw new Error(`Product ${it.product_id} unavailable.`);
    for (const r of recs.get(pr.id) ?? []) reqIng.set(r.ingredient_id, (reqIng.get(r.ingredient_id) ?? 0) + r.quantity_required * qty);
  }
  for (const [iid, need] of reqIng.entries()) {
    const ing = ingMap.get(iid);
    if (!ing || ing.current_stock < need) throw new Error(`INSUFFICIENT_STOCK: Not enough ${ing?.name ?? "ingredient"}.`);
  }

  const day = Number(cfg.current_sim_day), date = addDays(cfg.sim_start_date, day), now = new Date();
  const hr = clamp(now.getUTCHours(), cfg.opening_hour, cfg.closing_hour - 1);
  const ts = tsAt(date, hr, now.getUTCMinutes(), now.getUTCSeconds());
  const { count } = await sb.from("orders").select("*", { count: "exact", head: true }).eq("sim_day", day);
  const ordNum = `WEB-D${String(day).padStart(3,"0")}-${String((count ?? 0) + 1).padStart(4,"0")}`;

  let sub = 0, cogs = 0, prep = 0; const items: any[] = [], movs: any[] = [];
  for (const it of p.items) {
    const qty = Math.floor(Number(it.quantity)), pr = prodMap.get(it.product_id)!;
    const lr = r2(pr.selling_price * qty);
    const { lineCogs, unitCogs } = consumeItem(pr.id, qty, recs, ingMap, day, ts, ordNum, movs);
    sub = r2(sub + lr); cogs = r4(cogs + lineCogs); prep += pr.prep_time_seconds * qty;
    items.push({ product_id: pr.id, quantity: qty, unit_price: r2(pr.selling_price), unit_cogs: unitCogs, discount_amount: 0, line_revenue: lr, line_cogs: lineCogs, line_gross_profit: r4(lr - lineCogs) });
  }
  const gp = r4(sub - cogs), fee = r4(sub * feeRate(p.payment_method)), fee2 = r2(fee);
  const ordRes = await sb.from("orders").insert({ order_number: ordNum, sim_day: day, sim_date: date, sim_timestamp: ts, sim_hour: hr, customer_id: null, customer_name_snapshot: String(p.customer_name || "Walk-In Guest").trim().slice(0,80), channel: p.channel, order_source: "manual_web", status: "completed", subtotal: sub, discount_total: 0, tax_total: 0, total_amount: sub, total_cogs: cogs, gross_profit: gp, wait_time_seconds: prep + 45, satisfaction_rating: 4.80 }).select("id").single();
  if (ordRes.error || !ordRes.data) throw new Error(ordRes.error?.message || "Order insert failed");
  const oid = ordRes.data.id;

  await Promise.all([
    sb.from("order_items").insert(items.map((x) => ({ order_id: oid, ...x }))),
    sb.from("payments").insert({ order_id: oid, payment_method: p.payment_method, amount: sub, processing_fee: fee, status: "captured", paid_at_sim_timestamp: ts }),
    sb.from("inventory_movements").insert(movs.map(({ orderNumber: _o, ...m }) => ({ ...m, reference_id: oid }))),
  ]);
  if (fee2 > 0) await sb.from("operating_expenses").insert({ sim_day: day, sim_date: date, category: "payment_fees", description: `Web order ${ordNum} processing fee`, amount: fee2, reference_type: "order", reference_id: oid });
  await Promise.all(Array.from(reqIng.keys()).map((iid) => sb.from("ingredients").update({ current_stock: ingMap.get(iid).current_stock }).eq("id", iid)));
  await sb.rpc("sim_sync_availability");

  const cash = r2(Number(cfg.cash_balance) + sub - fee2);
  await sb.from("simulation_config").update({ cash_balance: cash, updated_at: new Date().toISOString() }).eq("id", 1);
  await sb.rpc("sim_reconcile_day", { p_sim_day: day, p_sim_date: date, p_ending_cash: cash });
  return { order_id: oid, order_number: ordNum, sim_day: day, sim_date: date, total_amount: sub, total_cogs: cogs };
}

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-ops-secret, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, st = 200) => new Response(JSON.stringify(b), { status: st, headers: { ...cors, "Content-Type": "application/json" } });
const sha256 = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, "0")).join("");

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json({ error: "Missing runtime env" }, 500);
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const sec = req.headers.get("x-ops-secret") || "";
  if (!sec) return json({ error: "Unauthorized" }, 401);
  const { data: valid, error: secErr } = await sb.rpc("verify_sim_secret", { p_hash: await sha256(sec) });
  if (secErr || !valid) return json({ error: "Unauthorized" }, 401);

  try {
    const body = await req.json();
    const action = body?.action;
    if (action === "advance_days") return json({ ok: true, action, result: await advanceDays(sb, Number(body?.days ?? 1)) });
    if (action === "place_manual_order") return json({ ok: true, action, result: await placeManualOrder(sb, { customer_name: String(body?.customer_name ?? "Walk-In Guest"), channel: body?.channel === "web_pickup" ? "web_pickup" : "walk_in", payment_method: body?.payment_method === "digital_wallet" || body?.payment_method === "cash" ? body.payment_method : "card", items: Array.isArray(body?.items) ? body.items : [] }) });
    if (action === "apply_decision") {
      const { data, error } = await sb.rpc("sim_apply_decision", { p_decision_type: String(body?.decision_type ?? ""), p_payload: body?.payload ?? {}, p_rationale: String(body?.rationale ?? "") });
      if (error) throw new Error(error.message);
      return json({ ok: true, action, result: data });
    }
    if (action === "tick_if_running") {
      const { data: cfg } = await sb.from("simulation_config").select("*").eq("id", 1).single();
      if (!cfg || cfg.status !== "running") return json({ ok: true, action, result: { ticked: false, status: cfg?.status, current_sim_day: Number(cfg?.current_sim_day ?? 0) } });
      const intMs = Math.max(15000, (Number(cfg.tick_interval_minutes) * 60000) / Math.max(0.25, Number(cfg.speed_multiplier) || 1));
      const due = Math.min(10, Math.floor((Date.now() - (cfg.last_real_tick_at ? new Date(cfg.last_real_tick_at).getTime() : 0)) / intMs));
      if (due < 1) return json({ ok: true, action, result: { ticked: false, status: "running", current_sim_day: Number(cfg.current_sim_day) } });
      const res = await advanceDays(sb, due);
      return json({ ok: true, action, result: { ticked: true, status: "running", current_sim_day: res.current_sim_day, days_simulated: res.days_simulated } });
    }
    if (action === "set_control") {
      const patch: any = { updated_at: new Date().toISOString() };
      if (body?.status === "running" || body?.status === "paused") { patch.status = body.status; if (body.status === "running") patch.last_real_tick_at = new Date().toISOString(); }
      if (body?.speed_multiplier !== undefined) patch.speed_multiplier = clamp(Number(body.speed_multiplier), 0.25, 20);
      if (body?.tick_interval_minutes !== undefined) patch.tick_interval_minutes = clamp(Math.round(Number(body.tick_interval_minutes)), 1, 1440);
      const { data, error } = await sb.from("simulation_config").update(patch).eq("id", 1).select("*").single();
      if (error) throw new Error(error.message);
      return json({ ok: true, action, result: data });
    }
    if (action === "reset_simulation") {
      for (const tbl of ["management_decisions","customer_lifecycle_events","customer_events","promotion_redemptions","inventory_movements","payments","order_items","orders","supplier_orders","operating_expenses","business_events"]) {
        await sb.from(tbl).delete().gte("id", 0);
      }
      await sb.from("promotion_daily_stats").delete().gte("promotion_id", 0);
      await sb.from("daily_metrics").delete().gte("sim_day", 0);
      await sb.from("customers").delete().gt("acquisition_sim_day", 0);
      const seedVal = body?.seed !== undefined && Number.isFinite(Number(body.seed)) ? Math.abs(Math.floor(Number(body.seed))) : null;
      const { data, error } = await sb.rpc("sim_restore_baseline", { p_seed: seedVal });
      if (error) throw new Error(error.message);
      await sb.from("simulation_config").update({ opening_hour: 7, closing_hour: 20 }).eq("id", 1);
      return json({ ok: true, action, result: data });
    }
    return json({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Simulation engine error";
    return json({ ok: false, error: msg }, msg.startsWith("INSUFFICIENT_STOCK") ? 409 : 500);
  }
});
