"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { SimulationConfig } from "@/lib/types";
import { formatSimDate, formatUsd } from "@/lib/format";

interface AppShellProps {
  config: SimulationConfig | null;
  children: React.ReactNode;
}

export function AppShell({ config, children }: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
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

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F4EE] text-[#1C1714] overflow-x-clip">
      <header className="sticky top-0 z-30 border-b border-[#E2DACD] bg-[#F7F4EE]/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between md:grid md:grid-cols-[1fr_auto_1fr] md:gap-4">
          {/* Left: Brand */}
          <div className="flex items-center justify-start">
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

          {/* Right: Cash Pill (Desktop) + Hamburger (Mobile) */}
          <div className="flex items-center justify-end gap-2">
            {config && (
              <div className="hidden md:flex items-center gap-2.5 px-3 py-1 border border-[#E2DACD] bg-[#EFECE4] text-xs font-mono tabular-nums whitespace-nowrap">
                <span className="text-[#5C4B3E]">CASH</span>
                <span className="font-semibold text-[#1C1714]">
                  {formatUsd(config.cash_balance)}
                </span>
              </div>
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
