"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, X, LogIn, LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AuthUserProfile, SimulationConfig } from "@/lib/types";
import { formatSimDate, formatUsd } from "@/lib/format";

interface AppShellProps {
  config: SimulationConfig | null;
  initialUser?: AuthUserProfile | null;
  children: React.ReactNode;
}

const ROLE_BADGE_MAP: Record<string, { label: string; cls: string }> = {
  admin: { label: "ADMIN", cls: "bg-[#1C1714] text-[#F7F4EE]" },
  manager: { label: "MGR", cls: "bg-[#235E45] text-white" },
  member: { label: "MEMBER", cls: "bg-[#EFECE4] text-[#5C4B3E] border border-[#D8CEBE]" },
};

export function AppShell({ config, initialUser, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [user, setUser] = useState<AuthUserProfile | null>(initialUser ?? null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (initialUser !== undefined) {
      setUser(initialUser);
    }
  }, [initialUser]);

  useEffect(() => {
    let active = true;
    const syncUser = async () => {
      try {
        const res = await fetch("/api/ops/auth", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (active) setUser(data.user ?? null);
      } catch {
        // ignore transient errors
      }
    };

    if (initialUser === undefined) {
      syncUser();
    }

    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        if (active) setUser(null);
      } else {
        syncUser();
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [initialUser]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      setUser(null);
      setMobileOpen(false);
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const simDay = config ? Number(config.current_sim_day) : 0;
  const simDate = config ? formatSimDate(config.sim_start_date, simDay) : "Jan 1, 2026";
  const isRunning = config?.status === "running";

  const navItems = [
    { href: "/", label: "Coffeehouse" },
    { href: "/ops", label: "Operations" },
    { href: "/decisions", label: "Decisions" },
    { href: "/analytics", label: "Analytics" },
    { href: "/sql-lab", label: "SQL Lab" },
  ];

  const statusPill = (
    <div className="inline-flex items-center gap-2 px-3 py-1 border border-[#E2DACD] bg-white text-xs font-mono tabular-nums">
      <span
        className={`h-2 w-2 rounded-full ${
          isRunning ? "bg-[#235E45] animate-pulse" : "bg-[#B45F24]"
        }`}
      />
      <span className="font-semibold text-[#1C1714]">
        DAY {String(simDay).padStart(3, "0")}
      </span>
      <span className="text-[#8C7A6B]">·</span>
      <span className="text-[#5C4B3E] uppercase">{simDate}</span>
      <span className="text-[#8C7A6B]">·</span>
      <span
        className={`uppercase font-semibold ${
          isRunning ? "text-[#235E45]" : "text-[#5C4B3E]"
        }`}
      >
        {isRunning ? "LIVE" : "PAUSED"}
      </span>
    </div>
  );

  const badge = user ? ROLE_BADGE_MAP[user.role] ?? ROLE_BADGE_MAP.member : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F4EE] text-[#1C1714] overflow-x-clip">
      <header className="sticky top-0 z-30 border-b border-[#E2DACD] bg-[#F7F4EE]/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-4">
          {/* Left: Brand */}
          <div className="flex items-center justify-start min-w-0">
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              className="group flex items-baseline gap-2.5 whitespace-nowrap"
            >
              <span className="font-serif text-xl sm:text-2xl tracking-tight font-medium text-[#1C1714]">
                Alder &amp; Roast
              </span>
              <span className="hidden xl:inline text-xs font-mono uppercase tracking-[0.14em] text-[#5C4B3E]">
                Est. 2026
              </span>
            </Link>
          </div>

          {/* Center: Desktop Navigation */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center justify-center gap-1 lg:gap-2"
          >
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${
                    active
                      ? "border-[#B45F24] text-[#1C1714]"
                      : "border-transparent text-[#5C4B3E] hover:text-[#1C1714]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Right: Account + Hamburger */}
          <div className="flex items-center justify-end gap-2 min-w-0">

            {user && badge ? (
              <div className="hidden md:flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 border border-[#E2DACD] bg-white text-xs font-mono whitespace-nowrap">
                <span className="max-w-[96px] truncate font-medium text-[#1C1714]">
                  {user.display_name}
                </span>
                <span className={`px-1.5 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                  {badge.label}
                </span>
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={handleSignOut}
                  title="Sign out"
                  aria-label="Sign out"
                  className="p-1 text-[#5C4B3E] hover:text-[#B5382A] transition-colors cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <Link
                href={`/login?next=${encodeURIComponent(pathname || "/")}`}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#1C1714] bg-white text-xs font-mono uppercase tracking-wider text-[#1C1714] hover:bg-[#1C1714] hover:text-[#F7F4EE] transition-colors whitespace-nowrap"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In
              </Link>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle navigation"
              aria-expanded={mobileOpen}
              className="md:hidden inline-flex items-center justify-center p-2 border border-[#E2DACD] bg-white text-[#1C1714] hover:border-[#1C1714] transition-colors cursor-pointer"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="md:hidden border-t border-[#E2DACD] bg-[#F7F4EE]">
            <nav className="px-4 py-3 space-y-1">
              {navItems.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`block px-3 py-2.5 text-sm font-medium border-l-2 transition-colors ${
                      active
                        ? "border-[#B45F24] bg-white text-[#1C1714] font-semibold"
                        : "border-transparent text-[#5C4B3E] hover:text-[#1C1714] hover:bg-white/60"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="px-4 py-3 border-t border-[#E2DACD] bg-white flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              {user && badge ? (
                <>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="truncate font-semibold text-[#1C1714]">{user.display_name}</span>
                    <span className={`px-1.5 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={signingOut}
                    onClick={handleSignOut}
                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E2DACD] text-[#B5382A]"
                  >
                    <LogOut className="h-3 w-3" />
                    Sign Out
                  </button>
                </>
              ) : (
                <Link
                  href={`/login?next=${encodeURIComponent(pathname || "/")}`}
                  onClick={() => setMobileOpen(false)}
                  className="w-full py-2 bg-[#1C1714] text-[#F7F4EE] text-center uppercase tracking-wider"
                >
                  Sign In / Register
                </Link>
              )}
            </div>

            <div className="px-4 py-3 border-t border-[#E2DACD] bg-[#EFECE4]/70 flex flex-wrap items-center justify-between gap-2">
              {statusPill}
              {config && (
                <div className="inline-flex items-center gap-2 px-2.5 py-1 border border-[#E2DACD] bg-white text-xs font-mono tabular-nums">
                  <span className="text-[#5C4B3E]">CASH</span>
                  <span className="font-semibold text-[#1C1714]">
                    {formatUsd(config.cash_balance)}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[#E2DACD] bg-[#EFECE4]/60 py-6 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 text-xs text-[#5C4B3E]">
          <div className="font-mono">
            ALDER &amp; ROAST COFFEE CO. · AUTONOMOUS DIGITAL BUSINESS ENGINE
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {config && (
              <div className="inline-flex items-center gap-2 px-2.5 py-1 border border-[#E2DACD] bg-white text-xs font-mono tabular-nums">
                <span className="text-[#5C4B3E]">CASH</span>
                <span className="font-semibold text-[#1C1714]">
                  {formatUsd(config.cash_balance)}
                </span>
              </div>
            )}
            {statusPill}
            <div className="font-mono">
              SEED {config?.seed ?? 20260101} · OPERATING HOURS{" "}
              {String(config?.opening_hour ?? 7).padStart(2, "0")}:00–
              {String(config?.closing_hour ?? 20).padStart(2, "0")}:00
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
