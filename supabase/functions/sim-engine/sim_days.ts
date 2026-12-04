import { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { DeterministicRng, clamp, round2, round4 } from "./rng.ts";
import {
  CustomerRow,
  IngredientRow,
  PendingMovement,
  ProductRow,
  RecipeRow,
  SimConfig,
  addDaysIso,
  canFulfill,
  consumeIngredientsForOrderItem,
  getPaymentFeeRate,
  makeSimTimestamp,
  syncProductAvailability,
} from "./sim_shared.ts";

const FIRST_NAMES = [
  "Avery", "Blake", "Camila", "Declan", "Emilia", "Finn", "Grace", "Henry", "Isla", "Jude",
  "Kira", "Landon", "Mila", "Nolan", "Olive", "Parker", "Quinn", "Ruby", "Sam", "Vera",
  "Wyatt", "Zara", "Adrian", "Bianca", "Carter", "Delilah", "Eli", "Fiona", "Graham", "Hazel"
];
const LAST_NAMES = [
  "Adams", "Baker", "Clark", "Davis", "Evans", "Flores", "Garcia", "Hall", "Irwin", "Jenkins",
  "Kim", "Lopez", "Martin", "Nguyen", "Ortiz", "Perez", "Reed", "Scott", "Torres", "Walker",
  "Young", "Zimmerman", "Bauer", "Coleman", "Dunn", "Fields", "Grant", "Hicks", "Kelly", "Lane"
];

const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
const WEEKDAY_W = [0.10, 0.17, 0.15, 0.09, 0.07, 0.11, 0.10, 0.06, 0.05, 0.04, 0.03, 0.02, 0.01];
const WEEKEND_W = [0.04, 0.09, 0.15, 0.17, 0.15, 0.12, 0.09, 0.07, 0.05, 0.03, 0.02, 0.01, 0.01];

function generateNewCustomer(
  rng: DeterministicRng,
  nextIdx: number,
  simDay: number,
  simDate: string,
  products: ProductRow[]
): Omit<CustomerRow, "id"> {
  const seg = rng.weightedPick<CustomerRow["segment"]>(
    ["loyal", "frequent", "occasional", "price_sensitive", "promo_driven", "premium", "churn_risk"],
    [0.14, 0.22, 0.26, 0.14, 0.10, 0.08, 0.06]
  );
  const cat = rng.weightedPick<"coffee" | "non_coffee" | "food">(["coffee", "non_coffee", "food"], [0.72, 0.18, 0.10]);
  const catProds = products.filter((p) => p.category === cat && p.is_active);
  const prefProd = catProds.length > 0 ? catProds[rng.int(0, catProds.length - 1)] : products[0];

  let priceSens = rng.range(0.25, 0.65);
  let promoSens = rng.range(0.25, 0.65);
  let visitFreq = rng.range(0.12, 0.28);
  let loyalty = rng.range(0.42, 0.65);
  let churnProb = rng.range(0.04, 0.10);

  if (seg === "loyal") {
    priceSens = rng.range(0.15, 0.35); visitFreq = rng.range(0.40, 0.60);
    loyalty = rng.range(0.78, 0.94); churnProb = rng.range(0.01, 0.03);
  } else if (seg === "frequent") {
    visitFreq = rng.range(0.32, 0.48); loyalty = rng.range(0.62, 0.80);
  } else if (seg === "price_sensitive") {
    priceSens = rng.range(0.70, 0.94); promoSens = rng.range(0.60, 0.85); visitFreq = rng.range(0.14, 0.26);
  } else if (seg === "promo_driven") {
    promoSens = rng.range(0.75, 0.96); priceSens = rng.range(0.55, 0.80); visitFreq = rng.range(0.14, 0.25);
  } else if (seg === "premium") {
    priceSens = rng.range(0.08, 0.24); visitFreq = rng.range(0.24, 0.40); loyalty = rng.range(0.60, 0.82);
  } else if (seg === "churn_risk") {
    visitFreq = rng.range(0.06, 0.14); loyalty = rng.range(0.18, 0.35); churnProb = rng.range(0.18, 0.32);
  }

  return {
    customer_code: `CUST-${String(nextIdx).padStart(4, "0")}`,
    full_name: `${FIRST_NAMES[rng.int(0, FIRST_NAMES.length - 1)]} ${LAST_NAMES[rng.int(0, LAST_NAMES.length - 1)]}`,
    segment: seg,
    acquisition_sim_day: simDay,
    acquisition_date: simDate,
    preferred_category: cat,
    preferred_product_id: prefProd ? prefProd.id : null,
    price_sensitivity: Number(priceSens.toFixed(3)),
    promo_sensitivity: Number(promoSens.toFixed(3)),
    base_visit_frequency: Number(visitFreq.toFixed(4)),
    preferred_channel: rng.weightedPick(["walk_in", "web_pickup", "delivery"], [0.58, 0.30, 0.12]),
    loyalty_score: Number(loyalty.toFixed(3)),
    satisfaction_score: seg === "churn_risk" ? 0.62 : 0.83,
    churn_probability: Number(churnProb.toFixed(3)),
    is_churned: false,
    total_orders: 0,
    total_spent: 0,
    last_order_sim_day: null,
  };
}

export async function advanceDays(supabase: SupabaseClient, requestedDays: number) {
  const daysToRun = clamp(Math.floor(requestedDays), 1, 30);

  const [cfgRes, ingRes, prodRes, recRes, custRes] = await Promise.all([
    supabase.from("simulation_config").select("*").eq("id", 1).single(),
    supabase.from("ingredients").select("*").order("id"),
    supabase.from("products").select("*").order("id"),
    supabase.from("product_recipes").select("*"),
    supabase.from("customers").select("*").order("id"),
  ]);
  if (cfgRes.error || !cfgRes.data) throw new Error(cfgRes.error?.message || "Missing simulation_config");
  if (ingRes.error) throw new Error(ingRes.error.message);
  if (prodRes.error) throw new Error(prodRes.error.message);
  if (recRes.error) throw new Error(recRes.error.message);
  if (custRes.error) throw new Error(custRes.error.message);

  const config = cfgRes.data as SimConfig;
  const rng = new DeterministicRng(Number(config.rng_state) || Number(config.seed));

  const ingredients: IngredientRow[] = (ingRes.data as IngredientRow[]).map((r) => ({
    ...r,
    unit_cost: Number(r.unit_cost),
    current_stock: Number(r.current_stock),
    initial_stock: Number(r.initial_stock),
    min_stock_level: Number(r.min_stock_level),
    reorder_point: Number(r.reorder_point),
    reorder_quantity: Number(r.reorder_quantity),
  }));
  const ingredientsById = new Map(ingredients.map((i) => [i.id, i]));

  const products: ProductRow[] = (prodRes.data as ProductRow[]).map((p) => ({
    ...p,
    selling_price: Number(p.selling_price),
    base_popularity: Number(p.base_popularity),
    quality_score: Number(p.quality_score),
  }));
  const activeProducts = products.filter((p) => p.is_active);
  const foodProducts = activeProducts.filter((p) => p.category === "food");
  const drinkProducts = activeProducts.filter((p) => p.category !== "food");

  const recipesByProduct = new Map<number, RecipeRow[]>();
  for (const r of recRes.data as RecipeRow[]) {
    const list = recipesByProduct.get(r.product_id) ?? [];
    list.push({ ...r, quantity_required: Number(r.quantity_required) });
    recipesByProduct.set(r.product_id, list);
  }

  const customers: CustomerRow[] = (custRes.data as CustomerRow[]).map((c) => ({
    ...c,
    price_sensitivity: Number(c.price_sensitivity),
    promo_sensitivity: Number(c.promo_sensitivity),
    base_visit_frequency: Number(c.base_visit_frequency),
    loyalty_score: Number(c.loyalty_score),
    satisfaction_score: Number(c.satisfaction_score),
    churn_probability: Number(c.churn_probability),
    total_spent: Number(c.total_spent),
  }));

  let nextCustomerIdx =
    customers.reduce((maxId, c) => {
      const n = Number.parseInt(c.customer_code.replace("CUST-", ""), 10);
      return Number.isFinite(n) && n > maxId ? n : maxId;
    }, customers.length) + 1;

  let cashBalance = Number(config.cash_balance);
  let totalOrdersCreated = 0;
  let totalRevenueAdded = 0;
  let currentDay = Number(config.current_sim_day);
  let lastSimDate = addDaysIso(config.sim_start_date, currentDay);

  for (let d = 0; d < daysToRun; d++) {
    currentDay += 1;
    const simDate = addDaysIso(config.sim_start_date, currentDay);
    lastSimDate = simDate;

    const dow = new Date(`${simDate}T00:00:00Z`).getUTCDay();
    const isWeekend = dow === 0 || dow === 6;
    const dowFactor = isWeekend ? 1.16 : dow === 5 ? 1.08 : dow === 1 ? 0.94 : 1.0;
    const demandMultiplier = Number((dowFactor * clamp(rng.normal(1.0, 0.10), 0.80, 1.24)).toFixed(3));

    const newCustCount = clamp(rng.poisson(3.4 * demandMultiplier), 1, 9);
    const newBatch: Array<Omit<CustomerRow, "id">> = [];
    for (let nc = 0; nc < newCustCount; nc++) {
      newBatch.push(generateNewCustomer(rng, nextCustomerIdx++, currentDay, simDate, activeProducts));
    }

    let insertedNew: CustomerRow[] = [];
    if (newBatch.length > 0) {
      const insCust = await supabase.from("customers").insert(newBatch).select("*");
      if (insCust.error) throw new Error(insCust.error.message);
      insertedNew = (insCust.data as CustomerRow[]).map((c) => ({
        ...c,
        price_sensitivity: Number(c.price_sensitivity),
        promo_sensitivity: Number(c.promo_sensitivity),
        base_visit_frequency: Number(c.base_visit_frequency),
        loyalty_score: Number(c.loyalty_score),
        satisfaction_score: Number(c.satisfaction_score),
        churn_probability: Number(c.churn_probability),
        total_spent: Number(c.total_spent),
      }));
      customers.push(...insertedNew);
      await supabase.from("customer_events").insert(
        insertedNew.map((c) => ({
          customer_id: c.id,
          sim_day: currentDay,
          sim_timestamp: makeSimTimestamp(simDate, config.opening_hour, rng.int(0, 55), rng.int(0, 59)),
          event_type: "acquired",
          metadata: { segment: c.segment, source: "organic_simulation" },
        }))
      );
    }

    const newIdSet = new Set(insertedNew.map((c) => c.id));
    const visitors: CustomerRow[] = [];
    for (const c of customers) {
      if (c.is_churned) continue;
      if (newIdSet.has(c.id)) { visitors.push(c); continue; }
      const prob = clamp(
        c.base_visit_frequency * (0.55 + 0.85 * c.loyalty_score) * (0.50 + 0.65 * c.satisfaction_score) * demandMultiplier,
        0.01,
        0.88
      );
      if (rng.next() < prob) visitors.push(c);
    }

    const scheduledVisits = visitors
      .map((customer) => ({
        customer,
        hour: rng.weightedPick(HOURS, isWeekend ? WEEKEND_W : WEEKDAY_W),
        minute: rng.int(0, 59),
        second: rng.int(0, 59),
      }))
      .sort((a, b) => a.hour * 3600 + a.minute * 60 + a.second - (b.hour * 3600 + b.minute * 60 + b.second));

    const hourLoad = new Map<number, number>();
    const dayOrders: Array<Record<string, unknown>> = [];
    const pendingItems: Array<Record<string, unknown>> = [];
    const pendingPayments: Array<Record<string, unknown>> = [];
    const pendingMovements: PendingMovement[] = [];
    const pendingEvents: Array<{ orderNumber?: string; customer_id: number; sim_day: number; sim_timestamp: string; event_type: string; product_id: number | null; metadata: Record<string, unknown> }> = [];
    const modifiedCustIds = new Set<number>();

    let stockoutWalkaways = 0, priceWalkaways = 0, returningToday = 0;
    let dayRev = 0, dayCogs = 0, dayGp = 0, dayFees = 0, daySatSum = 0, seq = 0;

    for (const { customer, hour, minute, second } of scheduledVisits) {
      const simTs = makeSimTimestamp(simDate, hour, minute, second);
      const pool = customer.preferred_category === "food" && rng.next() < 0.45 ? activeProducts : drinkProducts;
      const weights = pool.map((p) => {
        const catM = p.category === customer.preferred_category ? 1.85 : 1.0;
        const prefM = customer.preferred_product_id === p.id ? 2.4 : 1.0;
        const pricePen = Math.exp(-customer.price_sensitivity * Math.max(0, (p.selling_price - 4.0) * 0.25));
        return Math.max(0.01, p.base_popularity * catM * prefM * pricePen);
      });

      let chosen = rng.weightedPick(pool, weights);
      const wtpLimit = 9.2 - customer.price_sensitivity * 4.6;
      if (chosen.selling_price > wtpLimit && rng.next() < customer.price_sensitivity * 0.48) {
        priceWalkaways += 1;
        pendingEvents.push({
          customer_id: customer.id, sim_day: currentDay, sim_timestamp: simTs,
          event_type: "visit_price_walkaway", product_id: chosen.id,
          metadata: { selling_price: chosen.selling_price, wtp_limit: round2(wtpLimit) },
        });
        continue;
      }

      let substituted = false;
      if (!canFulfill(chosen.id, 1, recipesByProduct, ingredientsById)) {
        const subs = activeProducts.filter((p) => p.id !== chosen.id && p.category === chosen.category && canFulfill(p.id, 1, recipesByProduct, ingredientsById));
        if (subs.length > 0 && rng.next() < 0.60) {
          chosen = subs[rng.int(0, subs.length - 1)];
          substituted = true;
        } else {
          stockoutWalkaways += 1;
          customer.satisfaction_score = Number(clamp(customer.satisfaction_score - 0.08, 0.20, 0.99).toFixed(3));
          modifiedCustIds.add(customer.id);
          pendingEvents.push({
            customer_id: customer.id, sim_day: currentDay, sim_timestamp: simTs,
            event_type: "visit_stockout_walkaway", product_id: chosen.id,
            metadata: { product_name: chosen.name },
          });
          continue;
        }
      }

      const basket: Array<{ product: ProductRow; qty: number }> = [];
      const pQty = (customer.segment === "premium" || customer.segment === "loyal") && rng.next() < 0.14 && canFulfill(chosen.id, 2, recipesByProduct, ingredientsById) ? 2 : 1;
      basket.push({ product: chosen, qty: pQty });

      const foodProb = chosen.category !== "food"
        ? (hour >= 11 && hour <= 13 ? 0.36 : isWeekend ? 0.34 : 0.22) * (customer.segment === "premium" ? 1.25 : 1.0)
        : 0;
      if (rng.next() < foodProb && foodProducts.length > 0) {
        const availFood = foodProducts.filter((fp) => canFulfill(fp.id, 1, recipesByProduct, ingredientsById));
        if (availFood.length > 0) {
          basket.push({ product: rng.weightedPick(availFood, availFood.map((f) => f.base_popularity)), qty: 1 });
        }
      }

      seq += 1;
      const orderNumber = `ORD-D${String(currentDay).padStart(3, "0")}-${String(seq).padStart(4, "0")}`;
      let ordSub = 0, ordCogs = 0, ordPrep = 0;

      for (const item of basket) {
        const lineRev = round2(item.product.selling_price * item.qty);
        const { lineCogs, unitCogs } = consumeIngredientsForOrderItem(
          item.product.id, item.qty, recipesByProduct, ingredientsById, currentDay, simTs, orderNumber, pendingMovements
        );
        ordSub = round2(ordSub + lineRev);
        ordCogs = round4(ordCogs + lineCogs);
        ordPrep += item.product.prep_time_seconds * item.qty;
        pendingItems.push({
          orderNumber, product_id: item.product.id, quantity: item.qty,
          unit_price: round2(item.product.selling_price), unit_cogs: unitCogs,
          discount_amount: 0, line_revenue: lineRev, line_cogs: lineCogs,
          line_gross_profit: round4(lineRev - lineCogs),
        });
      }

      const hLoad = (hourLoad.get(hour) ?? 0) + 1;
      hourLoad.set(hour, hLoad);
      const waitSec = Math.round(ordPrep + hLoad * rng.range(8, 16));
      const waitPen = waitSec > 240 ? Math.min(0.85, (waitSec - 240) / 300) : 0;
      const satRating = Number(clamp(3.55 + chosen.quality_score * 1.35 - waitPen - (substituted ? 0.45 : 0) + rng.normal(0, 0.25), 1.0, 5.0).toFixed(2));
      const payMethod = rng.weightedPick<"card" | "digital_wallet" | "cash">(["card", "digital_wallet", "cash"], [0.58, 0.28, 0.14]);
      const fee = round4(ordSub * getPaymentFeeRate(payMethod));
      const ordGp = round4(ordSub - ordCogs);

      dayOrders.push({
        order_number: orderNumber, sim_day: currentDay, sim_date: simDate, sim_timestamp: simTs, sim_hour: hour,
        customer_id: customer.id, customer_name_snapshot: customer.full_name, channel: customer.preferred_channel,
        order_source: "autonomous", status: "completed", subtotal: ordSub, discount_total: 0, tax_total: 0,
        total_amount: ordSub, total_cogs: ordCogs, gross_profit: ordGp, wait_time_seconds: waitSec, satisfaction_rating: satRating,
      });
      pendingPayments.push({ orderNumber, payment_method: payMethod, amount: ordSub, processing_fee: fee, status: "captured", paid_at_sim_timestamp: simTs });
      pendingEvents.push({
        orderNumber, customer_id: customer.id, sim_day: currentDay, sim_timestamp: simTs,
        event_type: "visit_converted", product_id: chosen.id, metadata: { basket_items: basket.length, substituted },
      });

      if (!newIdSet.has(customer.id)) returningToday += 1;
      customer.total_orders += 1;
      customer.total_spent = round2(customer.total_spent + ordSub);
      customer.last_order_sim_day = currentDay;
      customer.satisfaction_score = Number(clamp(customer.satisfaction_score * 0.72 + (satRating / 5.0) * 0.28, 0.20, 0.99).toFixed(3));
      modifiedCustIds.add(customer.id);

      dayRev = round2(dayRev + ordSub);
      dayCogs = round4(dayCogs + ordCogs);
      dayGp = round4(dayGp + ordGp);
      dayFees = round4(dayFees + fee);
      daySatSum += satRating;
    }

    if (dayOrders.length > 0) {
      const ordIns = await supabase.from("orders").insert(dayOrders).select("id, order_number");
      if (ordIns.error) throw new Error(ordIns.error.message);
      const idMap = new Map((ordIns.data as Array<{ id: number; order_number: string }>).map((r) => [r.order_number, r.id]));

      const [oiR, payR, movR, evtR] = await Promise.all([
        supabase.from("order_items").insert(pendingItems.map(({ orderNumber, ...r }) => ({ order_id: idMap.get(String(orderNumber))!, ...r }))),
        supabase.from("payments").insert(pendingPayments.map(({ orderNumber, ...r }) => ({ order_id: idMap.get(String(orderNumber))!, ...r }))),
        supabase.from("inventory_movements").insert(pendingMovements.map(({ orderNumber, ...r }) => ({ reference_id: idMap.get(orderNumber)!, ...r }))),
        supabase.from("customer_events").insert(pendingEvents.map(({ orderNumber, ...r }) => ({ order_id: orderNumber ? idMap.get(orderNumber)! : null, ...r }))),
      ]);
      if (oiR.error) throw new Error(oiR.error.message);
      if (payR.error) throw new Error(payR.error.message);
      if (movR.error) throw new Error(movR.error.message);
      if (evtR.error) throw new Error(evtR.error.message);
    } else if (pendingEvents.length > 0) {
      await supabase.from("customer_events").insert(pendingEvents.map(({ orderNumber: _o, ...r }) => ({ order_id: null, ...r })));
    }

    let restockSpend = 0;
    const restockMovs: Array<Record<string, unknown>> = [];
    const eodTs = makeSimTimestamp(simDate, config.closing_hour, 15, 0);
    for (const ing of ingredients) {
      if (ing.current_stock <= ing.reorder_point) {
        const qty = round4(ing.reorder_quantity);
        const cost = round4(qty * ing.unit_cost);
        ing.current_stock = round4(ing.current_stock + qty);
        restockSpend = round2(restockSpend + cost);
        restockMovs.push({
          ingredient_id: ing.id, sim_day: currentDay, sim_timestamp: eodTs,
          movement_type: "supplier_restock", quantity_delta: qty, unit_cost: round4(ing.unit_cost),
          total_cost_impact: cost, balance_after: ing.current_stock, reference_type: "auto_replenish",
        });
      }
    }
    if (restockMovs.length > 0) {
      const rMov = await supabase.from("inventory_movements").insert(restockMovs);
      if (rMov.error) throw new Error(rMov.error.message);
    }

    cashBalance = round2(cashBalance + dayRev - dayFees - restockSpend);

    if (modifiedCustIds.size > 0) {
      await Promise.all(
        Array.from(modifiedCustIds).map((cid) => {
          const c = customers.find((x) => x.id === cid)!;
          return supabase.from("customers").update({
            total_orders: c.total_orders, total_spent: c.total_spent,
            last_order_sim_day: c.last_order_sim_day, satisfaction_score: c.satisfaction_score,
          }).eq("id", cid);
        })
      );
    }

    await Promise.all(ingredients.map((ing) => supabase.from("ingredients").update({ current_stock: ing.current_stock }).eq("id", ing.id)));

    const ordersCount = dayOrders.length;
    const dmRes = await supabase.from("daily_metrics").upsert({
      sim_day: currentDay, sim_date: simDate, total_orders: ordersCount, autonomous_orders: ordersCount,
      manual_orders: 0, stockout_walkaways: stockoutWalkaways, price_walkaways: priceWalkaways,
      gross_revenue: dayRev, discount_total: 0, net_revenue: dayRev, cogs: dayCogs, gross_profit: dayGp,
      restock_spend: restockSpend, payment_fees: dayFees, ending_cash_balance: cashBalance,
      new_customers: insertedNew.length, returning_customers: returningToday,
      avg_order_value: ordersCount > 0 ? round2(dayRev / ordersCount) : 0,
      avg_satisfaction: ordersCount > 0 ? Number((daySatSum / ordersCount).toFixed(2)) : null,
      demand_multiplier: demandMultiplier,
    });
    if (dmRes.error) throw new Error(dmRes.error.message);

    totalOrdersCreated += ordersCount;
    totalRevenueAdded = round2(totalRevenueAdded + dayRev);
  }

  await syncProductAvailability(supabase, products, recipesByProduct, ingredientsById);

  const cfgUpd = await supabase.from("simulation_config").update({
    current_sim_day: currentDay, rng_state: rng.getState(), cash_balance: cashBalance,
    last_real_tick_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq("id", 1);
  if (cfgUpd.error) throw new Error(cfgUpd.error.message);

  return {
    days_simulated: daysToRun, current_sim_day: currentDay, sim_date: lastSimDate,
    orders_created: totalOrdersCreated, revenue_added: totalRevenueAdded, cash_balance: cashBalance,
  };
}
