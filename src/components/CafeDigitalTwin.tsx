"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  AlertTriangle,
  PackageCheck,
  ArrowRight,
} from "lucide-react";
import {
  ManualOrderVisualSignal,
  ProductCatalogItem,
  StorefrontFeedOrder,
  StorefrontFeedRestock,
  StorefrontFeedWalkaway,
  StorefrontLiveFeed,
} from "@/lib/types";
import { formatUsd } from "@/lib/format";

interface CafeDigitalTwinProps {
  simDay: number;
  simDate: string;
  simStatus: "running" | "paused";
  catalog: ProductCatalogItem[];
  feed: StorefrontLiveFeed;
  manualOrderSignal: ManualOrderVisualSignal | null;
}

type TimelineEvent =
  | { kind: "order"; tsMs: number; labelTime: string; data: StorefrontFeedOrder }
  | { kind: "walkaway"; tsMs: number; labelTime: string; data: StorefrontFeedWalkaway }
  | { kind: "restock"; tsMs: number; labelTime: string; data: StorefrontFeedRestock };

interface StreamLogEntry {
  key: string;
  time: string;
  text: string;
  tone: "ok" | "promo" | "warn" | "restock";
}

interface CanvasBarista {
  id: string;
  name: string;
  role: string;
  x: number;
  y: number;
  homeX: number;
  targetX: number;
  busyTicks: number;
  maxBusy: number;
  shirt: string;
  hair: string;
  task: string;
}

interface CanvasCustomer {
  id: string;
  name: string;
  segment: string;
  orderNumber: string;
  itemsSummary: string;
  totalAmount: number;
  totalCogs: number;
  rating: string | null;
  discount: number;
  x: number;
  y: number;
  queueX: number;
  state: "to_counter" | "waiting_brew" | "to_seat" | "seated" | "leaving";
  waitTimer: number;
  seatIdx: number | null;
  isFoodOnly: boolean;
  walkawayReason: "stockout" | "price" | null;
  statusText: string;
  hairColor: string;
  done?: boolean;
}

interface CanvasCourier {
  x: number;
  y: number;
  state: "entering" | "unloading" | "exiting";
  timer: number;
  hasBox: boolean;
  label: string;
  supplierName: string;
  done?: boolean;
}

interface CanvasBubble {
  x: number;
  y: number;
  text: string;
  color: string;
  bg: string;
  life: number;
}

interface SteamParticle {
  x: number;
  y: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  isAlert: boolean;
}

const LOGICAL_W = 960;
const LOGICAL_H = 540;

// 8 generously spaced seats around 4 café tables so character tags never collide
const SEATS = [
  { x: 116, y: 294, tableX: 162, tableY: 294, side: -1 },
  { x: 208, y: 294, tableX: 162, tableY: 294, side: 1 },
  { x: 116, y: 406, tableX: 162, tableY: 406, side: -1 },
  { x: 208, y: 406, tableX: 162, tableY: 406, side: 1 },
  { x: 374, y: 294, tableX: 420, tableY: 294, side: -1 },
  { x: 466, y: 294, tableX: 420, tableY: 294, side: 1 },
  { x: 374, y: 406, tableX: 420, tableY: 406, side: -1 },
  { x: 466, y: 406, tableX: 420, tableY: 406, side: 1 },
];

const QUEUE_XS = [232, 302, 372, 442];
const HAIR_PALETTE = ["#29201B", "#4A2C2A", "#6D4C3D", "#1E293B", "#7C4D2B", "#3B2F2F"];

const SEGMENT_STYLES: Record<string, { shirt: string; tagBg: string; label: string }> = {
  loyal: { shirt: "#2563EB", tagBg: "#1E40AF", label: "Loyal" },
  promo_driven: { shirt: "#D97706", tagBg: "#B45309", label: "Promo" },
  premium: { shirt: "#7C3AED", tagBg: "#5B21B6", label: "Premium" },
  frequent: { shirt: "#0F766E", tagBg: "#115E59", label: "Frequent" },
  price_sensitive: { shirt: "#059669", tagBg: "#047857", label: "Budget" },
  occasional: { shirt: "#475569", tagBg: "#334155", label: "Occasional" },
  at_risk: { shirt: "#DC2626", tagBg: "#991B1B", label: "At Risk" },
  manual_web: { shirt: "#B45F24", tagBg: "#9A4E22", label: "Live Order" },
};

function getSegmentStyle(seg: string) {
  return SEGMENT_STYLES[seg] ?? { shirt: "#3B82F6", tagBg: "#1E293B", label: seg };
}

function shortName(fullName: string): string {
  const clean = fullName.trim();
  if (!clean) return "Guest";
  const first = clean.split(/\s+/)[0];
  return first.length > 10 ? first.slice(0, 10) : first;
}

function pickHair(seedStr: string): string {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) | 0;
  }
  return HAIR_PALETTE[Math.abs(hash) % HAIR_PALETTE.length];
}

function formatHourStamp(iso: string, fallbackHour?: number): string {
  if (iso) {
    const m = iso.match(/T(\d{2}:\d{2})/);
    if (m) return m[1];
  }
  const h = String(fallbackHour ?? 8).padStart(2, "0");
  return `${h}:00`;
}

function buildTimeline(feed: StorefrontLiveFeed): TimelineEvent[] {
  const events: TimelineEvent[] = [];

  feed.restocks.forEach((r, idx) => {
    events.push({
      kind: "restock",
      tsMs: idx,
      labelTime: "06:30",
      data: r,
    });
  });

  feed.orders.forEach((o) => {
    const parsed = Date.parse(o.sim_timestamp);
    events.push({
      kind: "order",
      tsMs: Number.isFinite(parsed) ? parsed : 10_000 + o.sim_hour * 3600_000 + o.id,
      labelTime: formatHourStamp(o.sim_timestamp, o.sim_hour),
      data: o,
    });
  });

  feed.walkaways.forEach((w) => {
    const parsed = Date.parse(w.sim_timestamp);
    events.push({
      kind: "walkaway",
      tsMs: Number.isFinite(parsed) ? parsed : 10_000 + w.id,
      labelTime: formatHourStamp(w.sim_timestamp, 10),
      data: w,
    });
  });

  events.sort((a, b) => a.tsMs - b.tsMs);
  return events;
}

function summarizeItems(items: Array<{ product_name: string; quantity: number }>): string {
  if (!items || items.length === 0) return "House Coffee";
  const first = items[0];
  const base = first.quantity > 1 ? `${first.quantity}× ${first.product_name}` : first.product_name;
  return items.length > 1 ? `${base} +${items.length - 1}` : base;
}

export function CafeDigitalTwin({
  simDay,
  simDate,
  simStatus,
  catalog,
  feed,
  manualOrderSignal,
}: CafeDigitalTwinProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [replayVersion, setReplayVersion] = useState(0);
  const [playedCount, setPlayedCount] = useState(0);
  const [inspectorText, setInspectorText] = useState(
    "Click any barista, patron, pastry case, espresso bar, or stockroom for live DB details"
  );
  const [streamLog, setStreamLog] = useState<StreamLogEntry[]>([]);

  const timeline = useMemo(() => buildTimeline(feed), [feed]);

  // Latest props in refs for zero-glitch 60fps rendering
  const feedRef = useRef(feed);
  feedRef.current = feed;
  const catalogRef = useRef(catalog);
  catalogRef.current = catalog;
  const simDayRef = useRef(simDay);
  simDayRef.current = simDay;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const speedRef = useRef(speed);
  speedRef.current = speed;

  const sceneRef = useRef<{
    tick: number;
    baristas: CanvasBarista[];
    customers: CanvasCustomer[];
    couriers: CanvasCourier[];
    bubbles: CanvasBubble[];
    steam: SteamParticle[];
    seatOccupants: Array<string | null>;
    cursor: number;
    nextSpawnTick: number;
    queueSlot: number;
    lastManualOrderId: number | null;
  }>({
    tick: 0,
    baristas: [
      {
        id: "barista-1",
        name: "Ari",
        role: "Lead Barista",
        x: 210,
        y: 138,
        homeX: 210,
        targetX: 210,
        busyTicks: 0,
        maxBusy: 75,
        shirt: "#1D4ED8",
        hair: "#1E1B18",
        task: "Ready at Espresso Bar",
      },
      {
        id: "barista-2",
        name: "Maya",
        role: "Pastry & POS",
        x: 455,
        y: 138,
        homeX: 455,
        targetX: 455,
        busyTicks: 0,
        maxBusy: 65,
        shirt: "#0F766E",
        hair: "#4A2C2A",
        task: "Ready at Counter",
      },
    ],
    customers: [],
    couriers: [],
    bubbles: [],
    steam: [],
    seatOccupants: SEATS.map(() => null),
    cursor: 0,
    nextSpawnTick: 14,
    queueSlot: 0,
    lastManualOrderId: null,
  });

  const pushStreamEntry = (entry: StreamLogEntry) => {
    setStreamLog((prev) => {
      if (prev.some((x) => x.key === entry.key)) return prev;
      return [entry, ...prev].slice(0, 6);
    });
  };

  const spawnOrderOnCanvas = (order: StorefrontFeedOrder, immediateLogTime: string) => {
    const sc = sceneRef.current;
    const allFood = order.items.length > 0 && order.items.every((it) => it.category === "food");
    const slotX = allFood ? 488 : QUEUE_XS[sc.queueSlot++ % QUEUE_XS.length];
    const custName = shortName(order.customer_name);

    const cust: CanvasCustomer = {
      id: `ord-${order.id}-${sc.tick}`,
      name: custName,
      segment: order.segment,
      orderNumber: order.order_number,
      itemsSummary: summarizeItems(order.items),
      totalAmount: order.total_amount,
      totalCogs: order.total_cogs,
      rating: order.satisfaction_rating !== null ? order.satisfaction_rating.toFixed(1) : null,
      discount: order.discount_total,
      x: 545 + ((order.id % 5) - 2) * 8,
      y: 516,
      queueX: slotX,
      state: "to_counter",
      waitTimer: 0,
      seatIdx: null,
      isFoodOnly: allFood,
      walkawayReason: null,
      statusText: `Ordering ${summarizeItems(order.items)}`,
      hairColor: pickHair(custName),
    };
    sc.customers.push(cust);
    if (sc.customers.length > 10) {
      const removed = sc.customers.shift();
      if (removed && removed.seatIdx !== null) {
        sc.seatOccupants[removed.seatIdx] = null;
      }
    }

    pushStreamEntry({
      key: `ord-${order.id}`,
      time: immediateLogTime,
      text: `${order.order_number} · ${summarizeItems(order.items)} · +${formatUsd(order.total_amount)}${
        order.discount_total > 0 ? " (Promo)" : ""
      }`,
      tone: order.discount_total > 0 ? "promo" : "ok",
    });
  };

  const spawnWalkawayOnCanvas = (walk: StorefrontFeedWalkaway, timeLabel: string) => {
    const sc = sceneRef.current;
    const custName = shortName(walk.customer_name);
    const cust: CanvasCustomer = {
      id: `walk-${walk.id}-${sc.tick}`,
      name: custName,
      segment: walk.segment,
      orderNumber: "NO-ORDER",
      itemsSummary: walk.product_name,
      totalAmount: 0,
      totalCogs: 0,
      rating: null,
      discount: 0,
      x: 545,
      y: 516,
      queueX: 520,
      state: "to_counter",
      waitTimer: 0,
      seatIdx: null,
      isFoodOnly: true,
      walkawayReason: walk.event_type === "visit_stockout_walkaway" ? "stockout" : "price",
      statusText:
        walk.event_type === "visit_stockout_walkaway"
          ? `Wanted ${walk.product_name} (Stockout)`
          : `Walkaway on price (${walk.product_name})`,
      hairColor: pickHair(custName),
    };
    sc.customers.push(cust);
    if (sc.customers.length > 10) {
      const removed = sc.customers.shift();
      if (removed && removed.seatIdx !== null) {
        sc.seatOccupants[removed.seatIdx] = null;
      }
    }

    pushStreamEntry({
      key: `walk-${walk.id}`,
      time: timeLabel,
      text:
        walk.event_type === "visit_stockout_walkaway"
          ? `Stockout walkaway: ${custName} (${walk.product_name})`
          : `Price walkaway: ${custName} (${walk.product_name})`,
      tone: "warn",
    });
  };

  const spawnRestockOnCanvas = (restock: StorefrontFeedRestock, timeLabel: string) => {
    const sc = sceneRef.current;
    sc.couriers.push({
      x: 896,
      y: 512,
      state: "entering",
      timer: 65,
      hasBox: true,
      label: `+${Math.round(restock.quantity)} ${restock.ingredient_name}`,
      supplierName: restock.supplier_name,
    });

    pushStreamEntry({
      key: `po-${restock.id}`,
      time: timeLabel,
      text: `${restock.po_number}: +${Math.round(restock.quantity)}${restock.unit} ${restock.ingredient_name}`,
      tone: "restock",
    });
  };

  const timelineRef = useRef<TimelineEvent[]>(timeline);
  timelineRef.current = timeline;

  // Reset timeline on new day or user Replay; pre-seat 2 patrons on distinct tables so cafe looks welcoming
  useEffect(() => {
    const sc = sceneRef.current;
    sc.customers = [];
    sc.couriers = [];
    sc.bubbles = [];
    sc.seatOccupants = SEATS.map(() => null);
    sc.cursor = 0;
    sc.nextSpawnTick = 12;
    sc.queueSlot = 0;
    setPlayedCount(0);
    setStreamLog([]);

    const initialOrders = timeline.filter((e) => e.kind === "order").slice(0, 2);
    const initialSeatIndices = [0, 5]; // Far apart: Table 1 left & Table 3 right
    initialOrders.forEach((ev, idx) => {
      if (ev.kind !== "order") return;
      const o = ev.data;
      const seatIdx = initialSeatIndices[idx] ?? idx;
      const custName = shortName(o.customer_name);
      sc.seatOccupants[seatIdx] = `init-${o.id}`;
      sc.customers.push({
        id: `init-${o.id}`,
        name: custName,
        segment: o.segment,
        orderNumber: o.order_number,
        itemsSummary: summarizeItems(o.items),
        totalAmount: o.total_amount,
        totalCogs: o.total_cogs,
        rating: o.satisfaction_rating !== null ? o.satisfaction_rating.toFixed(1) : null,
        discount: o.discount_total,
        x: SEATS[seatIdx].x,
        y: SEATS[seatIdx].y,
        queueX: QUEUE_XS[0],
        state: "seated",
        waitTimer: 170 + idx * 80,
        seatIdx,
        isFoodOnly: false,
        walkawayReason: null,
        statusText: `Enjoying ${summarizeItems(o.items)}`,
        hairColor: pickHair(custName),
      });
    });
  }, [feed.feed_sim_day, feed.orders.length, replayVersion]);

  // Spawn real manual order immediately on Counter Ticket submit
  useEffect(() => {
    if (!manualOrderSignal) return;
    const sc = sceneRef.current;
    if (sc.lastManualOrderId === manualOrderSignal.id) return;
    sc.lastManualOrderId = manualOrderSignal.id;

    spawnOrderOnCanvas(
      {
        id: manualOrderSignal.id,
        order_number: manualOrderSignal.order_number,
        sim_day: simDayRef.current,
        sim_hour: new Date().getHours(),
        sim_timestamp: new Date().toISOString(),
        customer_name: manualOrderSignal.customer_name,
        segment: "manual_web",
        channel: manualOrderSignal.channel,
        order_source: "manual_web",
        total_amount: manualOrderSignal.total_amount,
        discount_total: 0,
        total_cogs: manualOrderSignal.total_cogs,
        wait_time_seconds: 55,
        satisfaction_rating: 5.0,
        items: manualOrderSignal.items,
      },
      "NOW"
    );
  }, [manualOrderSignal]);

  // HD Retina-Scaled 60fps Canvas Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const syncCanvasResolution = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(LOGICAL_W * dpr);
      const targetH = Math.round(LOGICAL_H * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
    };

    syncCanvasResolution();
    window.addEventListener("resize", syncCanvasResolution);
    let rafId = 0;

    const addBubble = (x: number, y: number, text: string, color: string, bg: string) => {
      sceneRef.current.bubbles.push({ x, y, text, color, bg, life: 105 });
    };

    const fillRoundRect = (
      x: number,
      y: number,
      w: number,
      h: number,
      r: number,
      fill: string,
      stroke?: string
    ) => {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    };

    const drawCharacter = (
      x: number,
      y: number,
      opts: {
        name: string;
        shirt: string;
        hair: string;
        apron?: boolean;
        box?: boolean;
        walking: boolean;
        dotColor: string;
        tagBg: string;
        progress?: number;
        tick: number;
      }
    ) => {
      const cx = Math.round(x);
      const cy = Math.round(y);
      const bob = opts.walking ? Math.sin(opts.tick * 0.24) * 2.2 : 0;
      const stepOffset = opts.walking ? Math.sin(opts.tick * 0.24) * 2.5 : 0;

      // Soft elliptical ground shadow
      ctx.fillStyle = "rgba(28, 23, 20, 0.22)";
      ctx.beginPath();
      ctx.ellipse(cx, cy + 16, 12, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Animated crisp pixel legs & shoes
      ctx.fillStyle = "#1E293B";
      ctx.fillRect(cx - 7, cy + 6 + stepOffset * 0.5, 5, 9);
      ctx.fillRect(cx + 2, cy + 6 - stepOffset * 0.5, 5, 9);
      ctx.fillStyle = "#0F172A";
      ctx.fillRect(cx - 8, cy + 13 + stepOffset * 0.5, 6, 3);
      ctx.fillRect(cx + 2, cy + 13 - stepOffset * 0.5, 6, 3);

      // Arms
      ctx.fillStyle = opts.shirt;
      ctx.fillRect(cx - 12, cy - 6 + bob, 4, 10);
      ctx.fillRect(cx + 8, cy - 6 + bob, 4, 10);
      ctx.fillStyle = "#FDBA74";
      ctx.fillRect(cx - 12, cy + 3 + bob, 4, 3);
      ctx.fillRect(cx + 8, cy + 3 + bob, 4, 3);

      // Torso with crisp shading
      ctx.fillStyle = opts.shirt;
      ctx.fillRect(cx - 9, cy - 8 + bob, 18, 15);
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      ctx.fillRect(cx - 9, cy - 8 + bob, 18, 3);

      // Barista white apron + strap
      if (opts.apron) {
        ctx.fillStyle = "#FFFDF9";
        ctx.fillRect(cx - 7, cy - 4 + bob, 14, 12);
        ctx.fillStyle = "#D8CEBE";
        ctx.fillRect(cx - 7, cy + 1 + bob, 14, 1.5);
      }

      // Courier cardboard parcel
      if (opts.box) {
        fillRoundRect(cx - 12, cy - 4 + bob, 24, 13, 2, "#D97706", "#92400E");
        ctx.fillStyle = "#FDE68A";
        ctx.fillRect(cx - 11, cy + 1 + bob, 22, 2.5);
      }

      // Head + ears + cheeks + crisp eyes
      ctx.fillStyle = "#FDBA74";
      ctx.fillRect(cx - 8, cy - 23 + bob, 16, 15);
      // Hair cap & side framing
      ctx.fillStyle = opts.hair;
      ctx.fillRect(cx - 9, cy - 26 + bob, 18, 6);
      ctx.fillRect(cx - 9, cy - 22 + bob, 3, 7);
      ctx.fillRect(cx + 6, cy - 22 + bob, 3, 7);
      // Rosy cheeks & crisp eyes
      ctx.fillStyle = "#FB7185";
      ctx.fillRect(cx - 6, cy - 13 + bob, 3, 2);
      ctx.fillRect(cx + 3, cy - 13 + bob, 3, 2);
      ctx.fillStyle = "#1C1714";
      ctx.fillRect(cx - 4, cy - 17 + bob, 2.5, 3.5);
      ctx.fillRect(cx + 1.5, cy - 17 + bob, 2.5, 3.5);

      // Crisp HD Name Tag Pill
      ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
      const textW = ctx.measureText(opts.name).width;
      const pillW = Math.ceil(textW + 20);
      const pillH = 18;
      const px = Math.round(cx - pillW / 2);
      const py = Math.round(cy - 48 + bob);

      fillRoundRect(px, py, pillW, pillH, 5, opts.tagBg, "rgba(255,255,255,0.28)");
      ctx.fillStyle = opts.dotColor;
      ctx.beginPath();
      ctx.arc(px + 8, py + pillH / 2, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#FFFFFF";
      ctx.textBaseline = "middle";
      ctx.fillText(opts.name, px + 14, py + pillH / 2 + 0.5);
      ctx.textBaseline = "alphabetic";

      // Smooth radial brew progress ring beside barista tag
      if (opts.progress && opts.progress > 0) {
        const rx = px + pillW + 10;
        const ry = py + pillH / 2;
        ctx.strokeStyle = "#E2DACD";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(rx, ry, 7, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = "#B45F24";
        ctx.beginPath();
        ctx.arc(rx, ry, 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * opts.progress);
        ctx.stroke();
      }
    };

    const stepSimulation = () => {
      const sc = sceneRef.current;
      const curFeed = feedRef.current;
      const tl = timelineRef.current;
      const hasDowntime = curFeed.active_events.some((ev) => ev.event_type === "equipment_downtime");

      sc.tick++;

      // Chronological replay of real Supabase events
      if (isPlayingRef.current && tl.length > 0 && sc.tick >= sc.nextSpawnTick) {
        if (sc.cursor < tl.length) {
          const ev = tl[sc.cursor];
          if (ev.kind === "order") spawnOrderOnCanvas(ev.data, ev.labelTime);
          else if (ev.kind === "walkaway") spawnWalkawayOnCanvas(ev.data, ev.labelTime);
          else if (ev.kind === "restock") spawnRestockOnCanvas(ev.data, ev.labelTime);

          sc.cursor++;
          setPlayedCount(sc.cursor);
          sc.nextSpawnTick = sc.tick + (speedRef.current === 2 ? 44 : 80);
        } else {
          sc.cursor = 0;
          setPlayedCount(0);
          sc.nextSpawnTick = sc.tick + 115;
        }
      }

      // Soft steam particles from espresso grouphead
      if (sc.tick % 12 === 0) {
        sc.steam.push({
          x: 168 + Math.random() * 28,
          y: 90,
          vy: -0.45 - Math.random() * 0.25,
          radius: 3 + Math.random() * 2.5,
          life: 44,
          maxLife: 44,
          isAlert: hasDowntime,
        });
      }
      sc.steam.forEach((s) => {
        s.y += s.vy;
        s.x += Math.sin((sc.tick + s.life) * 0.1) * 0.25;
        s.life--;
      });
      sc.steam = sc.steam.filter((s) => s.life > 0);

      // Baristas
      for (const b of sc.baristas) {
        if (b.busyTicks > 0) {
          b.busyTicks--;
          if (b.busyTicks === 0) {
            b.task = "Ready";
            b.targetX = b.homeX;
          }
        }
        b.x += (b.targetX - b.x) * 0.12;
      }

      // Customer movement
      const moveSpeed = speedRef.current === 2 ? 3.2 : 2.1;
      for (const c of sc.customers) {
        if (c.state === "to_counter") {
          const tx = c.walkawayReason ? 520 : c.queueX;
          const ty = 208;
          const dx = tx - c.x;
          const dy = ty - c.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 4) {
            if (c.walkawayReason) {
              c.state = "leaving";
              addBubble(
                c.x,
                c.y - 54,
                c.walkawayReason === "stockout" ? "✕ Sold Out" : "$ Too High",
                "#FEE2E2",
                "#991B1B"
              );
            } else {
              c.state = "waiting_brew";
              const wait = Math.max(42, Math.min(108, hasDowntime ? 94 : 58));
              c.waitTimer = wait;
              c.statusText = `Waiting for ${c.itemsSummary}`;
              const barista = c.isFoodOnly ? sc.baristas[1] : sc.baristas[0];
              barista.maxBusy = wait;
              barista.busyTicks = wait;
              barista.targetX = c.isFoodOnly ? 488 : 185;
              barista.task = `Preparing ${c.itemsSummary}`;
            }
          } else {
            c.x += (dx / dist) * moveSpeed;
            c.y += (dy / dist) * moveSpeed;
          }
        } else if (c.state === "waiting_brew") {
          c.waitTimer--;
          if (c.waitTimer <= 0) {
            const label =
              c.discount > 0
                ? `+${formatUsd(c.totalAmount)} (-${formatUsd(c.discount)})`
                : `+${formatUsd(c.totalAmount)}`;
            addBubble(c.x, c.y - 54, label, "#DCFCE7", "#14532D");

            const freeIdx = sc.seatOccupants.findIndex((occ) => occ === null);
            if (freeIdx >= 0) {
              sc.seatOccupants[freeIdx] = c.id;
              c.seatIdx = freeIdx;
              c.state = "to_seat";
              c.statusText = `Walking to table (${c.itemsSummary})`;
            } else {
              c.state = "leaving";
              c.statusText = `Takeaway pickup (${c.itemsSummary})`;
            }
          }
        } else if (c.state === "to_seat") {
          const seat = c.seatIdx !== null ? SEATS[c.seatIdx] : SEATS[0];
          const dx = seat.x - c.x;
          const dy = seat.y - c.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 4) {
            c.x = seat.x;
            c.y = seat.y;
            c.state = "seated";
            c.waitTimer = 165;
            c.statusText = `Enjoying ${c.itemsSummary}`;
            if (c.rating) {
              addBubble(c.x, c.y - 54, `★ ${c.rating}`, "#FEF3C7", "#78350F");
            }
          } else {
            c.x += (dx / dist) * moveSpeed;
            c.y += (dy / dist) * moveSpeed;
          }
        } else if (c.state === "seated") {
          c.waitTimer--;
          if (c.waitTimer <= 0) {
            if (c.seatIdx !== null) {
              sc.seatOccupants[c.seatIdx] = null;
              c.seatIdx = null;
            }
            c.state = "leaving";
            c.statusText = "Departing";
          }
        } else if (c.state === "leaving") {
          const dx = 545 - c.x;
          const dy = 528 - c.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 5) {
            c.done = true;
          } else {
            c.x += (dx / dist) * moveSpeed;
            c.y += (dy / dist) * moveSpeed;
          }
        }
      }
      sc.customers = sc.customers.filter((c) => !c.done);

      // Supplier couriers
      for (const cr of sc.couriers) {
        if (cr.state === "entering") {
          const dy = 285 - cr.y;
          if (Math.abs(dy) < 3) {
            cr.state = "unloading";
            addBubble(815, 232, cr.label, "#D1FAE5", "#064E3B");
          } else {
            cr.y += Math.sign(dy) * 2.1;
          }
        } else if (cr.state === "unloading") {
          cr.timer--;
          if (cr.timer <= 0) {
            cr.hasBox = false;
            cr.state = "exiting";
          }
        } else if (cr.state === "exiting") {
          cr.y += 2.2;
          if (cr.y > 530) cr.done = true;
        }
      }
      sc.couriers = sc.couriers.filter((cr) => !cr.done);

      // Bubbles
      for (const b of sc.bubbles) {
        b.y -= 0.42;
        b.life--;
      }
      sc.bubbles = sc.bubbles.filter((b) => b.life > 0);
    };

    const drawScene = () => {
      const sc = sceneRef.current;
      const curFeed = feedRef.current;
      const curCat = catalogRef.current;
      const hasDowntime = curFeed.active_events.some((ev) => ev.event_type === "equipment_downtime");
      const activePromo = curFeed.active_promos[0];

      // 1. High-resolution Warm Hardwood Cafe Floor + Cool Stone Stockroom
      ctx.fillStyle = "#EADFC9";
      ctx.fillRect(0, 62, 676, LOGICAL_H - 62);
      ctx.strokeStyle = "rgba(139, 94, 60, 0.14)";
      ctx.lineWidth = 1;
      for (let y = 62; y < LOGICAL_H; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(676, y);
        ctx.stroke();
        const offset = ((y - 62) / 28) % 2 === 0 ? 0 : 48;
        for (let x = offset; x < 676; x += 96) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + 28);
          ctx.stroke();
        }
      }

      // Bar workzone tiled floor
      ctx.fillStyle = "#E1D4BC";
      ctx.fillRect(88, 62, 528, 108);

      // Stockroom tile floor
      for (let y = 62; y < LOGICAL_H; y += 32) {
        for (let x = 676; x < LOGICAL_W; x += 32) {
          const even = (x / 32 + y / 32) % 2 === 0;
          ctx.fillStyle = even ? "#D9CDB6" : "#CFC2A8";
          ctx.fillRect(x, y, 32, 32);
        }
      }

      // Soft sunlight shafts from upper windows
      ctx.fillStyle = "rgba(255, 250, 232, 0.25)";
      ctx.beginPath();
      ctx.moveTo(525, 62);
      ctx.lineTo(635, 62);
      ctx.lineTo(575, 260);
      ctx.lineTo(465, 260);
      ctx.closePath();
      ctx.fill();

      // 2. Top Walnut Wall & Wainscoting
      ctx.fillStyle = "#3E2F26";
      ctx.fillRect(0, 0, LOGICAL_W, 60);
      ctx.fillStyle = "#2A1E17";
      ctx.fillRect(0, 56, LOGICAL_W, 6);

      // Framed Chalkboard Menu Sign
      fillRoundRect(272, 10, 224, 40, 4, "#1C1917", "#A67B5B");
      ctx.textAlign = "center";
      ctx.font = "bold 12px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = "#FDE68A";
      ctx.fillText("ALDER & ROAST", 384, 27);
      ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = activePromo ? "#6EE7B7" : "#D6D3D1";
      ctx.fillText(
        activePromo ? `PROMO ACTIVE: ${activePromo.code}` : "SMALL-BATCH ROASTERY",
        384,
        42
      );
      ctx.textAlign = "left";

      // Mullioned Cafe Window
      fillRoundRect(524, 12, 112, 36, 3, "#BAE6FD", "#E7DFD2");
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.fillRect(532, 16, 16, 28);
      ctx.fillStyle = "#E7DFD2";
      ctx.fillRect(579, 12, 3, 36);
      ctx.fillRect(524, 29, 112, 3);

      // 3. Espresso Bar Counter & Equipment
      // Counter shadow
      ctx.fillStyle = "rgba(28,23,20,0.14)";
      ctx.fillRect(92, 178, 524, 8);
      // Marble countertop
      fillRoundRect(92, 118, 520, 44, 4, "#7C583F", "#4A3222");
      ctx.fillStyle = "#F3ECE0";
      ctx.fillRect(96, 121, 512, 14);
      // Walnut front slats
      ctx.fillStyle = "#4A3222";
      ctx.fillRect(92, 162, 520, 18);
      ctx.fillStyle = "#6F4E37";
      for (let x = 104; x < 606; x += 24) {
        ctx.fillRect(x, 165, 14, 12);
      }

      // Dual-Group Espresso Machine
      fillRoundRect(142, 90, 82, 46, 4, "#CBD5E1", "#64748B");
      ctx.fillStyle = "#475569";
      ctx.fillRect(148, 96, 70, 16);
      // Cup warmer cups + portafilters
      ctx.fillStyle = "#FFFDF9";
      ctx.fillRect(156, 84, 10, 6);
      ctx.fillRect(172, 84, 10, 6);
      ctx.fillRect(188, 84, 10, 6);
      ctx.fillStyle = "#1E293B";
      ctx.fillRect(158, 118, 14, 10);
      ctx.fillRect(192, 118, 14, 10);
      // Status LED
      ctx.fillStyle = hasDowntime
        ? Math.floor(sc.tick / 12) % 2 === 0
          ? "#EA580C"
          : "#FDE047"
        : "#22C55E";
      ctx.beginPath();
      ctx.arc(212, 104, 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (hasDowntime) {
        ctx.fillStyle = "#FDE047";
        ctx.font = "bold 11px sans-serif";
        ctx.fillText("⚠", 177, 109);
      }

      // Burr Grinder
      fillRoundRect(236, 102, 24, 34, 3, "#334155", "#1E293B");
      fillRoundRect(241, 90, 14, 12, 2, "rgba(186,230,253,0.7)", "#475569");

      // POS Register
      fillRoundRect(378, 100, 48, 34, 4, "#1E293B", "#0F172A");
      fillRoundRect(384, 104, 36, 18, 2, "#38BDF8");
      ctx.fillStyle = "#E0F2FE";
      ctx.font = "bold 8px monospace";
      ctx.fillText("POS", 393, 116);

      // Glass Pastry Display Case (real food stock)
      const foodItems = curCat.filter((p) => p.category === "food" && p.is_active);
      const totalFoodUnits = foodItems.reduce((sum, p) => sum + Number(p.max_producible_units), 0);
      fillRoundRect(476, 94, 114, 46, 4, "#E0F2FE", "#64748B");
      ctx.fillStyle = "#94A3B8";
      ctx.fillRect(476, 116, 114, 2);
      if (totalFoodUnits > 0) {
        const count = Math.min(5, Math.max(1, Math.ceil(totalFoodUnits / 12)));
        for (let i = 0; i < count; i++) {
          fillRoundRect(486 + i * 20, 102, 14, 9, 3, "#D97706", "#92400E");
          fillRoundRect(488 + i * 20, 123, 14, 9, 3, "#F59E0B", "#B45309");
        }
      } else {
        fillRoundRect(490, 106, 86, 22, 3, "#991B1B");
        ctx.fillStyle = "#FEE2E2";
        ctx.font = "bold 10px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillText("SOLD OUT", 533, 121);
        ctx.textAlign = "left";
      }
      // Glass specular highlight
      ctx.strokeStyle = "rgba(255,255,255,0.65)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(484, 134);
      ctx.lineTo(504, 98);
      ctx.stroke();

      // 4. Stockroom Partition & Real Ingredient Levels
      ctx.fillStyle = "#8B5E3C";
      ctx.fillRect(670, 60, 10, 294);
      ctx.fillRect(670, 344, 96, 10);
      ctx.fillRect(844, 344, 116, 10);
      ctx.fillStyle = "#A67B5B";
      ctx.fillRect(670, 60, 10, 4);

      ctx.font = "bold 11px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = "#5C4B3E";
      ctx.fillText("STOCKROOM", 782, 84);
      ctx.fillText("SEATING LOUNGE", 64, 250);

      const findIng = (kw: string) =>
        curFeed.ingredients.find((ing) => ing.name.toLowerCase().includes(kw));
      const beans = findIng("bean");
      const milk = findIng("milk");
      const pastry = findIng("croissant") ?? findIng("dough") ?? findIng("flour");

      const drawStockCard = (
        x: number,
        y: number,
        w: number,
        label: string,
        ing: typeof beans,
        accent: string
      ) => {
        const ratio = ing
          ? Math.max(0.05, Math.min(1, ing.current_stock / Math.max(1, ing.initial_stock)))
          : 0.75;
        const low = ing ? ing.current_stock <= ing.reorder_point : false;
        fillRoundRect(x, y, w, 46, 5, "#FFFDF9", low ? "#B5382A" : "#C7B8A1");
        ctx.font = "bold 10px ui-monospace, monospace";
        ctx.fillStyle = low ? "#B5382A" : "#1C1714";
        ctx.fillText(label, x + 8, y + 16);
        if (ing) {
          ctx.textAlign = "right";
          ctx.font = "600 10px ui-monospace, monospace";
          ctx.fillStyle = "#5C4B3E";
          ctx.fillText(`${Math.round(ing.current_stock)}${ing.unit}`, x + w - 8, y + 16);
          ctx.textAlign = "left";
        }
        // Fill bar
        fillRoundRect(x + 8, y + 26, w - 16, 10, 3, "#EFECE4");
        fillRoundRect(
          x + 8,
          y + 26,
          Math.max(8, Math.round((w - 16) * ratio)),
          10,
          3,
          low ? "#DC2626" : accent
        );
      };

      drawStockCard(696, 102, 240, "COFFEE BEANS", beans, "#9A4E22");
      drawStockCard(696, 160, 240, "WHOLE MILK", milk, "#0284C7");
      drawStockCard(696, 218, 240, "PASTRY & BAKERY", pastry, "#D97706");

      // Delivery Door
      fillRoundRect(860, 488, 76, 44, 4, "#475569", "#1E293B");
      ctx.fillStyle = "#F8FAFC";
      ctx.font = "bold 10px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillText("DELIVERY", 898, 514);
      ctx.textAlign = "left";

      // 5. Seating Lounge (4 spacious tables + chairs + coffee cups + sofa + plants)
      const drawnTables = new Set<string>();
      for (const s of SEATS) {
        // Chair behind/under seat
        fillRoundRect(s.x - 10, s.y + 4, 20, 12, 3, "#7C583F", "#4A3222");

        const key = `${s.tableX},${s.tableY}`;
        if (!drawnTables.has(key)) {
          drawnTables.add(key);
          // Table shadow + top
          ctx.fillStyle = "rgba(28,23,20,0.14)";
          ctx.fillRect(s.tableX - 28, s.tableY - 12, 56, 36);
          fillRoundRect(s.tableX - 28, s.tableY - 18, 56, 36, 6, "#A67B5B", "#6F4E37");
          fillRoundRect(s.tableX - 23, s.tableY - 13, 46, 26, 4, "#C2956E");
        }

        // Tiny porcelain coffee cup when seat is occupied
        const occ = sc.customers.some((c) => c.seatIdx !== null && SEATS[c.seatIdx] === s && c.state === "seated");
        if (occ) {
          ctx.fillStyle = "#FFFDF9";
          ctx.beginPath();
          ctx.arc(s.tableX + s.side * 12, s.tableY, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#6F4E37";
          ctx.beginPath();
          ctx.arc(s.tableX + s.side * 12, s.tableY, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Cozy terracotta lounge sofa + area rug
      fillRoundRect(26, 456, 152, 66, 6, "rgba(180,95,36,0.14)", "rgba(180,95,36,0.28)");
      fillRoundRect(38, 466, 128, 42, 6, "#9A4E22", "#6E3514");
      fillRoundRect(46, 476, 112, 24, 4, "#B46234");

      // Layered leafy plants
      const drawPlant = (px: number, py: number) => {
        ctx.fillStyle = "rgba(28,23,20,0.16)";
        ctx.beginPath();
        ctx.ellipse(px, py + 15, 13, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        fillRoundRect(px - 9, py + 2, 18, 13, 3, "#9A3412", "#7C2D12");
        ctx.fillStyle = "#15803D";
        ctx.beginPath();
        ctx.arc(px, py - 4, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#22C55E";
        ctx.beginPath();
        ctx.arc(px - 4, py - 8, 7, 0, Math.PI * 2);
        ctx.arc(px + 5, py - 6, 7, 0, Math.PI * 2);
        ctx.fill();
      };
      drawPlant(34, 266);
      drawPlant(636, 266);
      drawPlant(636, 470);

      // Main Entrance Doormat
      fillRoundRect(496, 502, 98, 30, 4, "#3E2F26", "#1C1714");
      ctx.fillStyle = "#F7F4EE";
      ctx.font = "bold 11px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillText("ENTRANCE", 545, 521);
      ctx.textAlign = "left";

      // 6. Soft Steam Particles
      for (const s of sc.steam) {
        const alpha = Math.max(0, s.life / s.maxLife) * 0.55;
        ctx.fillStyle = s.isAlert
          ? `rgba(234, 88, 12, ${alpha})`
          : `rgba(255, 255, 255, ${alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // 7. Baristas
      for (const b of sc.baristas) {
        const progress = b.busyTicks > 0 ? 1 - b.busyTicks / b.maxBusy : 0;
        drawCharacter(b.x, b.y, {
          name: b.name,
          shirt: b.shirt,
          hair: b.hair,
          apron: true,
          walking: Math.abs(b.targetX - b.x) > 1.5,
          dotColor: b.busyTicks > 0 ? "#38BDF8" : "#22C55E",
          tagBg: "#1C1714",
          progress,
          tick: sc.tick,
        });
      }

      // 8. Customers (Y-sorted so lower sprites naturally overlap upper ones)
      const sortedCustomers = [...sc.customers].sort((a, b) => a.y - b.y);
      for (const c of sortedCustomers) {
        const seg = getSegmentStyle(c.segment);
        drawCharacter(c.x, c.y, {
          name: c.name,
          shirt: seg.shirt,
          hair: c.hairColor,
          walking: c.state !== "seated" && c.state !== "waiting_brew",
          dotColor: c.walkawayReason ? "#EF4444" : c.discount > 0 ? "#FACC15" : "#22C55E",
          tagBg: seg.tagBg,
          tick: sc.tick,
        });
      }

      // 9. Supplier Couriers
      for (const cr of sc.couriers) {
        drawCharacter(cr.x, cr.y, {
          name: "Supplier",
          shirt: "#0284C7",
          hair: "#1E293B",
          box: cr.hasBox,
          walking: cr.state !== "unloading",
          dotColor: "#38BDF8",
          tagBg: "#0369A1",
          tick: sc.tick,
        });
      }

      // 10. Crisp Floating Data Bubbles
      ctx.font = "bold 11px ui-monospace, SFMono-Regular, Menlo, monospace";
      for (const b of sc.bubbles) {
        const bw = Math.ceil(ctx.measureText(b.text).width + 16);
        const bh = 20;
        const bx = Math.max(8, Math.min(LOGICAL_W - bw - 8, Math.round(b.x - bw / 2)));
        const by = Math.max(66, Math.round(b.y));
        fillRoundRect(bx, by, bw, bh, 5, b.bg, b.color);
        ctx.fillStyle = b.color;
        ctx.textBaseline = "middle";
        ctx.fillText(b.text, bx + 8, by + bh / 2 + 0.5);
        ctx.textBaseline = "alphabetic";
      }

      // 11. Top-Left Crisp Digital Twin HUD Badge
      fillRoundRect(14, 14, 178, 28, 6, "rgba(255,253,249,0.94)", "#D8CEBE");
      ctx.fillStyle = "#235E45";
      ctx.beginPath();
      ctx.arc(28, 28, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = "bold 11px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = "#1C1714";
      ctx.textBaseline = "middle";
      ctx.fillText(`LIVE TWIN · DAY ${String(simDayRef.current).padStart(3, "0")}`, 38, 28.5);
      ctx.textBaseline = "alphabetic";
    };

    const tickLoop = () => {
      stepSimulation();
      drawScene();
      rafId = window.requestAnimationFrame(tickLoop);
    };

    rafId = window.requestAnimationFrame(tickLoop);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", syncCanvasResolution);
    };
  }, []);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * LOGICAL_W;
    const py = ((e.clientY - rect.top) / rect.height) * LOGICAL_H;
    const sc = sceneRef.current;

    for (const b of sc.baristas) {
      if (Math.hypot(px - b.x, py - b.y) < 32) {
        setInspectorText(`${b.name} (${b.role}) · ${b.busyTicks > 0 ? b.task : "Ready at bar"}`);
        return;
      }
    }

    for (const c of sc.customers) {
      if (Math.hypot(px - c.x, py - c.y) < 32) {
        const segLabel = getSegmentStyle(c.segment).label;
        const fin =
          c.totalAmount > 0
            ? `${c.orderNumber} · ${formatUsd(c.totalAmount)} (COGS ${formatUsd(c.totalCogs, 4)})`
            : "No purchase";
        setInspectorText(
          `${c.name} [${segLabel}] · ${c.statusText} · ${fin}${c.rating ? ` · ${c.rating}★` : ""}`
        );
        return;
      }
    }

    if (px >= 130 && px <= 265 && py >= 75 && py <= 155) {
      const downtimeEv = feed.active_events.find((ev) => ev.event_type === "equipment_downtime");
      setInspectorText(
        downtimeEv
          ? `Espresso Bar · ${downtimeEv.title} (${downtimeEv.description})`
          : "Espresso Bar #1 · Operating normally (93°C · 9 bar)"
      );
      return;
    }

    if (px >= 470 && px <= 600 && py >= 80 && py <= 160) {
      const foods = catalog.filter((p) => p.category === "food");
      const summary = foods
        .map((f) => `${f.name}: ${f.in_stock ? `${f.max_producible_units} left` : "Out of Stock"}`)
        .join(" · ");
      setInspectorText(`Pastry Display · ${summary || "Bakery items ready"}`);
      return;
    }

    if (px >= 675 && px <= LOGICAL_W) {
      const low = feed.ingredients.filter((i) => i.current_stock <= i.reorder_point);
      setInspectorText(
        low.length > 0
          ? `Stockroom · ${low.length} ingredient(s) at/below reorder point: ${low.map((i) => i.name).join(", ")}`
          : `Stockroom · All ${feed.ingredients.length} ingredients stocked above reorder point`
      );
      return;
    }

    setInspectorText(
      `Cafe Floor · Replay Day ${feed.feed_sim_day} (${simDate}) · ${feed.orders.length} orders loaded`
    );
  };

  const lowIngredients = feed.ingredients.filter((i) => i.current_stock <= i.reorder_point);
  const downtimeEvent = feed.active_events.find((ev) => ev.event_type === "equipment_downtime");

  return (
    <div className="mt-7 grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
      {/* Left: HD Pixel-Art Cafe Canvas */}
      <div className="xl:col-span-8 flex flex-col border border-[#D8CEBE] bg-[#FFFDF9] rounded-sm overflow-hidden">
        <div className="px-3.5 py-2 border-b border-[#E2DACD] bg-[#F7F4EE] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono uppercase tracking-wider text-[#235E45] font-semibold">
              <span
                className={`w-2 h-2 rounded-full ${
                  simStatus === "running" || isPlaying ? "bg-[#235E45] animate-pulse" : "bg-[#B45F24]"
                }`}
              />
              Live Cafe Digital Twin · Day {feed.feed_sim_day}
            </span>
            {feed.active_promos[0] && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-[#B45F24]/10 text-[#9A4E22] font-mono text-[11px]">
                <Sparkles className="h-3 w-3" />
                {feed.active_promos[0].code}
              </span>
            )}
            {downtimeEvent && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-[#B5382A]/10 text-[#B5382A] font-mono text-[11px]">
                <AlertTriangle className="h-3 w-3" />
                Espresso Slow
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 font-mono text-[11px]">
            <span className="text-[#5C4B3E] mr-1 tabular-nums">
              {timeline.length > 0 ? `Event ${playedCount}/${timeline.length}` : "Idle"}
            </span>
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="inline-flex items-center gap-1 px-2 py-1 border border-[#D8CEBE] bg-white text-[#1C1714] hover:border-[#1C1714] transition-colors cursor-pointer"
            >
              {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              {isPlaying ? "Pause" : "Play"}
            </button>
            <button
              type="button"
              onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))}
              className="px-2 py-1 border border-[#D8CEBE] bg-white text-[#1C1714] hover:border-[#1C1714] transition-colors cursor-pointer"
            >
              {speed}×
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(true);
                setReplayVersion((v) => v + 1);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 border border-[#D8CEBE] bg-white text-[#1C1714] hover:border-[#1C1714] transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Replay
            </button>
          </div>
        </div>

        <div className="bg-[#EADFC9]">
          <canvas
            ref={canvasRef}
            width={LOGICAL_W}
            height={LOGICAL_H}
            onClick={handleCanvasClick}
            className="w-full block aspect-video cursor-pointer"
          />
        </div>

        <div className="px-3.5 py-2 border-t border-[#E2DACD] bg-[#FFFDF9] flex items-center justify-between gap-3 text-xs">
          <span className="font-mono text-[#5C4B3E] truncate">{inspectorText}</span>
          <span className="font-mono text-[11px] text-[#9A4E22] shrink-0">
            Click Floor to Inspect
          </span>
        </div>
      </div>

      {/* Right: Real Operational Stream */}
      <div className="xl:col-span-4 border border-[#D8CEBE] bg-[#FFFDF9] rounded-sm p-4 flex flex-col justify-between gap-3">
        <div className="space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[#E2DACD]">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9A4E22] font-semibold">
                Live Operational Stream
              </div>
              <div className="text-xs text-[#5C4B3E]">
                Replaying real PostgreSQL events · Day {feed.feed_sim_day}
              </div>
            </div>
            <span className="w-2 h-2 rounded-full bg-[#235E45] animate-pulse" />
          </div>

          {feed.active_events.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {feed.active_events.slice(0, 2).map((ev) => (
                <span
                  key={ev.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono bg-[#B45F24]/10 text-[#9A4E22] border border-[#B45F24]/25"
                >
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  {ev.title}
                </span>
              ))}
            </div>
          )}

          {streamLog.length === 0 ? (
            <div className="py-6 text-xs text-[#5C4B3E] leading-relaxed">
              {timeline.length === 0
                ? "No simulated events recorded for the current day yet. Place a live counter order below or advance a day in Operations."
                : "Starting chronological replay of the day's orders, walkaways, and deliveries..."}
            </div>
          ) : (
            <ul className="space-y-2 text-xs font-mono">
              {streamLog.map((entry) => {
                const toneClass =
                  entry.tone === "warn"
                    ? "text-[#B5382A]"
                    : entry.tone === "promo"
                      ? "text-[#9A4E22]"
                      : entry.tone === "restock"
                        ? "text-[#1D4ED8]"
                        : "text-[#235E45]";
                return (
                  <li
                    key={entry.key}
                    className="flex items-start gap-2 pb-1.5 border-b border-[#EFECE4] last:border-0"
                  >
                    <span className="text-[#8C7A6B] shrink-0">{entry.time}</span>
                    <span className={`${toneClass} leading-snug`}>{entry.text}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="pt-3 border-t border-[#E2DACD] space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#5C4B3E]">
              <PackageCheck className="h-3.5 w-3.5 text-[#235E45]" />
              Stockroom Health
            </span>
            <span
              className={`font-mono font-semibold ${
                lowIngredients.length > 0 ? "text-[#B45F24]" : "text-[#235E45]"
              }`}
            >
              {lowIngredients.length > 0
                ? `${lowIngredients.length} at Reorder Point`
                : `${feed.ingredients.length}/${feed.ingredients.length} Healthy`}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] font-mono pt-1">
            <Link href="/ops" className="text-[#5C4B3E] hover:text-[#1C1714] underline">
              Operations Console
            </Link>
            <Link
              href="/analytics"
              className="inline-flex items-center gap-1 text-[#9A4E22] hover:text-[#1C1714] font-semibold"
            >
              Open Analytics
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
