import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserProfile, isAdmin } from "@/lib/auth";
import { UserRole } from "@/lib/types";

export const dynamic = "force-dynamic";

const VALID_ROLES = new Set<UserRole>(["admin", "manager", "member"]);

export async function GET() {
  const actor = await getCurrentUserProfile();
  if (!actor) {
    return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 });
  }
  if (!isAdmin(actor)) {
    return NextResponse.json({ ok: false, error: "Admin access required." }, { status: 403 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_profiles")
    .select("id, email, display_name, role, created_at")
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, users: data ?? [] });
}

export async function PATCH(req: NextRequest) {
  const actor = await getCurrentUserProfile();
  if (!actor) {
    return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 });
  }
  if (!isAdmin(actor)) {
    return NextResponse.json({ ok: false, error: "Only Admin can change roles." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const userId = String(body?.user_id ?? "").trim();
    const nextRole = String(body?.role ?? "") as UserRole;

    if (!userId || !VALID_ROLES.has(nextRole)) {
      return NextResponse.json({ ok: false, error: "Invalid user_id or role." }, { status: 400 });
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("user_profiles")
      .update({ role: nextRole })
      .eq("id", userId)
      .select("id, email, display_name, role, created_at")
      .single();

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true, user: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update user role";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
