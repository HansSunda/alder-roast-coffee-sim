import "server-only";
import { createClient } from "@/lib/supabase/server";
import { AuthUserProfile, UserRole } from "@/lib/types";

export type { AuthUserProfile, UserRole };

export async function getCurrentUserProfile(): Promise<AuthUserProfile | null> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) return null;

    const { data: profile, error: profErr } = await supabase
      .from("user_profiles")
      .select("id, email, display_name, role")
      .eq("id", user.id)
      .single();

    if (profErr || !profile) {
      return {
        id: user.id,
        email: user.email ?? "",
        display_name: (user.email ?? "User").split("@")[0],
        role: "member",
      };
    }

    const role: UserRole =
      profile.role === "admin" || profile.role === "manager" ? profile.role : "member";

    return {
      id: String(profile.id),
      email: String(profile.email ?? user.email ?? ""),
      display_name: String(profile.display_name ?? (user.email ?? "User").split("@")[0]),
      role,
    };
  } catch {
    return null;
  }
}

export function canManageOps(user: AuthUserProfile | null): boolean {
  return !!user && (user.role === "admin" || user.role === "manager");
}

export function isAdmin(user: AuthUserProfile | null): boolean {
  return !!user && user.role === "admin";
}
