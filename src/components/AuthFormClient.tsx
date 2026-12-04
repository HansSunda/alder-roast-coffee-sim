"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn, UserPlus, CheckCircle2, AlertCircle, Shield } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AppShell } from "./AppShell";
import { SimulationConfig } from "@/lib/types";

export function AuthFormClient({
  config,
  nextPath,
  initialError,
}: {
  config: SimulationConfig | null;
  nextPath: string;
  initialError: string | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!email.trim() || !password) {
      setErrorMsg("Email dan password wajib diisi.");
      return;
    }

    if (mode === "signup" && password.length < 6) {
      setErrorMsg("Password minimal 6 karakter.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();

      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        router.push(nextPath || "/");
        router.refresh();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              display_name: displayName.trim() || email.trim().split("@")[0],
            },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath || "/")}`,
          },
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        if (data.session) {
          router.push(nextPath || "/");
          router.refresh();
        } else {
          setInfoMsg(
            "Akun berhasil dibuat! Silakan cek inbox/spam email kamu untuk klik link verifikasi sebelum login."
          );
          setMode("signin");
        }
      }
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan saat menghubungi Supabase Auth.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell config={config}>
      <div className="max-w-md mx-auto px-4 py-10 sm:py-14 space-y-6">
        <div className="bg-white border border-[#E2DACD] p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#B45F24] font-semibold">
              Account Access · Supabase Auth
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl text-[#1C1714]">
              {mode === "signin" ? "Sign in to Alder & Roast" : "Create a Member Account"}
            </h1>
            <p className="text-xs text-[#5C4B3E] leading-relaxed">
              Seluruh laporan, analitik, dan SQL Lab tetap terbuka untuk umum. Login diperlukan untuk membuat pesanan, menggerakkan simulasi, atau mengubah kebijakan bisnis.
            </p>
          </div>

          <div className="grid grid-cols-2 border border-[#E2DACD] bg-[#F7F4EE] p-1 text-xs font-mono">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setErrorMsg(null);
              }}
              className={`py-2 uppercase tracking-wider cursor-pointer transition-colors ${
                mode === "signin" ? "bg-[#1C1714] text-[#F7F4EE]" : "text-[#5C4B3E] hover:text-[#1C1714]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setErrorMsg(null);
              }}
              className={`py-2 uppercase tracking-wider cursor-pointer transition-colors ${
                mode === "signup" ? "bg-[#1C1714] text-[#F7F4EE]" : "text-[#5C4B3E] hover:text-[#1C1714]"
              }`}
            >
              Register
            </button>
          </div>

          {infoMsg && (
            <div className="p-3 border border-[#235E45]/30 bg-[#235E45]/10 text-xs text-[#235E45] flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 border border-[#B5382A]/30 bg-[#B5382A]/10 text-xs text-[#B5382A] flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {mode === "signup" && (
              <div>
                <label className="block font-mono uppercase tracking-wider text-[#5C4B3E] mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={50}
                  placeholder="e.g., Hanif / Budi"
                  className="w-full px-3 py-2 text-sm bg-[#F7F4EE] border border-[#E2DACD] focus:outline-none focus:border-[#1C1714]"
                />
              </div>
            )}

            <div>
              <label className="block font-mono uppercase tracking-wider text-[#5C4B3E] mb-1">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3 py-2 text-sm bg-[#F7F4EE] border border-[#E2DACD] focus:outline-none focus:border-[#1C1714]"
              />
            </div>

            <div>
              <label className="block font-mono uppercase tracking-wider text-[#5C4B3E] mb-1">
                Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 6 characters"
                className="w-full px-3 py-2 text-sm bg-[#F7F4EE] border border-[#E2DACD] focus:outline-none focus:border-[#1C1714]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 bg-[#1C1714] text-[#F7F4EE] text-xs font-mono uppercase tracking-[0.14em] hover:bg-[#B45F24] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {mode === "signin" ? <LogIn className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
              {loading
                ? mode === "signin"
                  ? "Signing in..."
                  : "Creating account..."
                : mode === "signin"
                  ? "Sign In"
                  : "Create Account"}
            </button>
          </form>

          <div className="pt-4 border-t border-[#E2DACD] space-y-1.5 text-xs text-[#5C4B3E]">
            <div className="inline-flex items-center gap-1.5 font-mono uppercase text-[11px] text-[#1C1714] font-semibold">
              <Shield className="h-3.5 w-3.5 text-[#235E45]" />
              Role Permissions
            </div>
            <ul className="space-y-1 text-[11px] leading-relaxed">
              <li>
                <strong>Member</strong> (otomatis untuk pendaftar baru): Bisa pesan kopi live di Counter Ticket.
              </li>
              <li>
                <strong>Manager</strong> (dipromosikan Admin): Bisa menjalankan simulasi &amp; keputusan di <code>/ops</code> dan <code>/decisions</code> (tanpa akses Reset).
              </li>
              <li>
                <strong>Admin</strong> (otomatis akun pertama): Akses penuh termasuk Reset simulasi &amp; kelola role tim.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
