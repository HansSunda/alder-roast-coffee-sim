import { NextRequest, NextResponse } from "next/server";
import {
  OPS_COOKIE_NAME,
  createOpsSessionToken,
  getExpectedPasscode,
  isOpsAuthenticated,
} from "@/lib/ops-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const authenticated = await isOpsAuthenticated();
  return NextResponse.json({ authenticated });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const passcode = String(body?.passcode ?? "");
    if (!passcode || passcode !== getExpectedPasscode()) {
      return NextResponse.json({ ok: false, error: "Invalid operations passcode." }, { status: 401 });
    }

    const token = createOpsSessionToken();
    const res = NextResponse.json({ ok: true, authenticated: true });
    res.cookies.set(OPS_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true, authenticated: false });
  res.cookies.set(OPS_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
