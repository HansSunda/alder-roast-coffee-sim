import { NextResponse } from "next/server";
import { getCurrentUserProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUserProfile();
  return NextResponse.json({ authenticated: !!user, user });
}

export async function POST() {
  return NextResponse.json(
    { ok: false, error: "Legacy passcode login has been replaced by Supabase Auth. Please sign in at /login." },
    { status: 410 }
  );
}

export async function DELETE() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  return NextResponse.json({ ok: true, authenticated: false, user: null });
}
