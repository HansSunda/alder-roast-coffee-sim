"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SimulationConfig } from "@/lib/types";
import { formatSimDate, formatUsd } from "@/lib/format";

interface AppShellProps {
  config: SimulationConfig | null;
  children: React.ReactNode;
}

export function AppShell({ config, children }: AppShellProps) {
  const pathname = usePathname();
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

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F4EE] text-[#1C1714]">
      <header className="sticky top-0 z-30 border-b border-[#E2DACD] bg-[#F7F4EE]/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-8">
            <Link href="/" className="group flex items-baseline gap-2.5">
              <span className="font-serif text-xl sm:text-2xl tracking-tight font-medium text-[#1C1714]">
                Alder &amp; Roast
              </span>
              <span className="hidden sm:inline text-xs font-mono uppercase tracking-[0.14em] text-[#5C4B3E]">
                Est. 2026
              </span>
            </Link>

            <nav className="flex items-center gap-1 sm:gap-2">
              {navItems.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`px-3 py-1.5 text-sm font-medium transition-colors border-b-2 ${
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
          </div>

          <div className="flex items-center gap-3">
            {config && (
              <div className="hidden md:flex items-center gap-3 px-3 py-1 border border-[#E2DACD] bg-[#EFECE4] text-xs font-mono tabular-nums">
                <span className="text-[#5C4B3E]">CASH</span>
                <span className="font-semibold text-[#1C1714]">
                  {formatUsd(config.cash_balance)}
                </span>
              </div>
            )}

            <div className="flex items-center gap-2 px-3 py-1.5 border border-[#E2DACD] bg-white text-xs font-mono tabular-nums">
              <span
                className={`h-2 w-2 rounded-full ${
                  isRunning ? "bg-[#235E45] animate-pulse" : "bg-[#B45F24]"
                }`}
              />
              <span className="font-semibold text-[#1C1714]">
                DAY {String(simDay).padStart(3, "0")}
              </span>
              <span className="text-[#8C7A6B]">·</span>
              <span className="hidden sm:inline text-[#5C4B3E] uppercase">
                {simDate}
              </span>
              <span className="text-[#8C7A6B] hidden sm:inline">·</span>
              <span
                className={`uppercase font-semibold ${
                  isRunning ? "text-[#235E45]" : "text-[#5C4B3E]"
                }`}
              >
                {isRunning ? "LIVE" : "PAUSED"}
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[#E2DACD] bg-[#EFECE4]/60 py-6 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[#5C4B3E]">
          <div className="font-mono">
            ALDER &amp; ROAST COFFEE CO. · AUTONOMOUS DIGITAL BUSINESS ENGINE
          </div>
          <div className="font-mono">
            SEED {config?.seed ?? 20260101} · OPERATING HOURS{" "}
            {String(config?.opening_hour ?? 7).padStart(2, "0")}:00–
            {String(config?.closing_hour ?? 20).padStart(2, "0")}:00
          </div>
        </div>
      </footer>
    </div>
  );
}
