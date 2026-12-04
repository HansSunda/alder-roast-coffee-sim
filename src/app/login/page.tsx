import { redirect } from "next/navigation";
import { getPublicSupabase } from "@/lib/supabase";
import { getCurrentUserProfile } from "@/lib/auth";
import { AuthFormClient } from "@/components/AuthFormClient";
import { SimulationConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  const rawNext = params?.next ?? "/";
  const nextPath = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

  const user = await getCurrentUserProfile();
  if (user) {
    redirect(nextPath);
  }

  const supabase = getPublicSupabase();
  const { data: cfg } = await supabase
    .from("simulation_config")
    .select("*")
    .eq("id", 1)
    .single();

  return (
    <AuthFormClient
      config={(cfg as SimulationConfig | null) ?? null}
      nextPath={nextPath}
      initialError={params?.error ? "Authentication callback failed or expired. Please sign in again." : null}
    />
  );
}
