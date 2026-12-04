import { NextRequest, NextResponse } from "next/server";
import { getCurrentUserProfile } from "@/lib/auth";
import { callSimEngine } from "@/lib/sim-client";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const user = await getCurrentUserProfile();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Please sign in at /login to place a live counter order." },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const customerName = String(body?.customer_name ?? "").trim();
    const channel = body?.channel === "web_pickup" ? "web_pickup" : "walk_in";
    const paymentMethod =
      body?.payment_method === "digital_wallet" || body?.payment_method === "cash"
        ? body.payment_method
        : "card";
    const rawItems = Array.isArray(body?.items) ? body.items : [];

    if (rawItems.length === 0 || rawItems.length > 10) {
      return NextResponse.json(
        { error: "Please select between 1 and 10 distinct menu items." },
        { status: 400 }
      );
    }

    const items = rawItems.map((it: { product_id?: unknown; quantity?: unknown }) => ({
      product_id: Number(it.product_id),
      quantity: Math.floor(Number(it.quantity)),
    }));

    for (const it of items) {
      if (
        !Number.isFinite(it.product_id) ||
        it.product_id <= 0 ||
        !Number.isFinite(it.quantity) ||
        it.quantity <= 0 ||
        it.quantity > 20
      ) {
        return NextResponse.json({ error: "Invalid product or quantity in cart." }, { status: 400 });
      }
    }

    const result = await callSimEngine("place_manual_order", {
      customer_name: customerName || user.display_name || "Walk-In Guest",
      channel,
      payment_method: paymentMethod,
      items,
    });

    return NextResponse.json({ ok: true, order: result });
  } catch (err) {
    const e = err as Error & { status?: number };
    return NextResponse.json(
      { ok: false, error: e.message || "Failed to place order" },
      { status: e.status === 409 ? 409 : 500 }
    );
  }
}
