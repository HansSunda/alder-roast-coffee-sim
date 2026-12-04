import { NextRequest, NextResponse } from "next/server";
import { isOpsAuthenticated } from "@/lib/ops-auth";
import { callSimEngine } from "@/lib/sim-client";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const authed = await isOpsAuthenticated();
  if (!authed) {
    return NextResponse.json(
      { ok: false, error: "Operations control is locked. Unlock with the Ops passcode first." },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const action = String(body?.action ?? "");

    if (!["advance_days", "set_control", "reset_simulation", "tick_if_running"].includes(action)) {
      return NextResponse.json({ ok: false, error: "Unsupported simulation action." }, { status: 400 });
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
