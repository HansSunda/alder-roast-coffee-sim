import { NextRequest, NextResponse } from "next/server";
import { canManageOps, getCurrentUserProfile, isAdmin } from "@/lib/auth";
import { callSimEngine } from "@/lib/sim-client";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const user = await getCurrentUserProfile();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Sign in required to control simulation." },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const action = String(body?.action ?? "");

    if (!["advance_days", "set_control", "reset_simulation", "tick_if_running"].includes(action)) {
      return NextResponse.json({ ok: false, error: "Unsupported simulation action." }, { status: 400 });
    }

    if (action === "reset_simulation" && !isAdmin(user)) {
      return NextResponse.json(
        { ok: false, error: "Only Admin accounts can reset the simulation." },
        { status: 403 }
      );
    }

    if (!canManageOps(user)) {
      return NextResponse.json(
        { ok: false, error: "Manager or Admin role required. Ask an Admin to upgrade your role." },
        { status: 403 }
      );
    }

    const result = await callSimEngine(action, body);
    return NextResponse.json({ ok: true, action, result });
  } catch (err) {
    const e = err as Error & { status?: number };
    return NextResponse.json(
      { ok: false, error: e.message || "Simulation command failed" },
      { status: e.status ?? 500 }
    );
  }
}
