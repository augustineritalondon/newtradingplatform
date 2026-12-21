#!/bin/bash
set -e

echo "Building Phase 1: Overview..."

mkdir -p app/components

# 1. Shared sidebar
cat > app/components/Sidebar.tsx <<'EOF'
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const navigation = [
  { label: "Overview", href: "/", icon: "◫" },
  { label: "Trade", href: "/trade", icon: "⇄" },
  { label: "Market", href: "/market", icon: "⌁" },
  { label: "Strategies", href: "/strategies", icon: "◈" },
  { label: "Trade History", href: "/history", icon: "◷" },
  { label: "Backtesting", href: "/backtesting", icon: "▥" },
  { label: "Risk Management", href: "/risk", icon: "⬡" },
  { label: "Settings", href: "/settings", icon: "⟿" },
];

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[250px] flex-col border-r border-white/[0.07] bg-[#0d1422] lg:flex">
      <div className="flex h-[76px] items-center gap-3 border-b border-white/[0.07] px-6">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500 text-lg font-bold">
          D
        </div>
        <div>
          <p className="text-sm font-semibold tracking-wide">DERIV TRADER</p>
          <p className="text-[10px] tracking-[2px] text-slate-500">
            TRADING TERMINAL
          </p>
        </div>
      </div>

      <div className="px-5 pt-8">
        <p className="mb-4 text-[10px] font-semibold tracking-[2px] text-slate-500">
          WORKSPACE
        </p>
        <nav className="space-y-1">
          {navigation.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm transition ${
                  active
                    ? "border border-blue-400/20 bg-blue-500/10 font-medium text-blue-400"
                    : "text-slate-400 hover:bg-white/[0.04] hover:text-white"
                }`}
              >
                <span className="w-5 text-center text-lg">{item.icon}</span>
                {item.label}
                {item.label === "Backtesting" && (
                  <span className="ml-auto rounded bg-blue-500/15 px-2 py-0.5 text-[9px] text-blue-400">
                    NEW
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="mt-auto p-5">
        <div className="rounded-xl border border-white/[0.07] bg-[#141e30] p-4">
          <div className="mb-3 flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-blue-400" />
            <span className="text-xs font-medium text-slate-300">
              Preview workspace
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Exploring the trading terminal interface.
          </p>
          <div className="mt-3 rounded-md bg-white/[0.04] px-3 py-2 text-[10px] text-slate-400">
            Sample data
          </div>
        </div>
        <p className="mt-5 text-center text-[10px] text-slate-600">
          DERIV TRADING PLATFORM · v1.0
        </p>
      </div>
    </aside>
  );
}
EOF

# 2. Root layout (no preferences provider or backend dependency)
cat > app/layout.tsx <<'EOF'
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Deriv Trading Platform",
  description:
    "Synthetic indices trading, market analysis and strategy backtesting platform.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">{children}</body>
    </html>
  );
}
EOF

# 3. Global theme
cat > app/globals.css <<'EOF'
@import "tailwindcss";

:root {
  color-scheme: dark;
  --background: #090e19;
  --foreground: #f1f5f9;
  --surface: #111a29;
  --surface-secondary: #0c1422;
  --border: rgba(255, 255, 255, 0.07);
  --muted: #94a3b8;
  --accent: #3b82f6;
}

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --font-sans: var(--font-geist-sans);
  --font-mono: var(--font-geist-mono);
}

* {
  box-sizing: border-box;
}

html {
  min-height: 100%;
  background: var(--background);
  scroll-behavior: smooth;
}

body {
  min-height: 100vh;
  margin: 0;
  background: var(--background);
  color: var(--foreground);
  font-family: Arial, Helvetica, sans-serif;
  -webkit-font-smoothing: antialiased;
}

button,
a {
  -webkit-tap-highlight-color: transparent;
}

button {
  cursor: pointer;
}

::selection {
  background: rgba(59, 130, 246, 0.3);
  color: white;
}

::-webkit-scrollbar {
  width: 7px;
  height: 7px;
}

::-webkit-scrollbar-track {
  background: #090e19;
}

::-webkit-scrollbar-thumb {
  border-radius: 10px;
  background: #263449;
}

::-webkit-scrollbar-thumb:hover {
  background: #3b4d66;
}
EOF

# 4. Overview page with local sample data and local interactions
cat > app/page.tsx <<'EOF'
"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import Sidebar from "./components/Sidebar";

const DEFAULT_SYMBOL = "Volatility 25 Index";

const marketData: Record<
  string,
  { bid: number; ask: number; previous: number; spread: number }
> = {
  "Volatility 10 Index": {
    bid: 10432.18,
    ask: 10433.02,
    previous: 10420.64,
    spread: 0.84,
  },
  "Volatility 25 Index": {
    bid: 3092.452,
    ask: 3093.405,
    previous: 3088.72,
    spread: 0.953,
  },
  "Volatility 50 Index": {
    bid: 5821.64,
    ask: 5822.91,
    previous: 5812.32,
    spread: 1.27,
  },
  "Volatility 75 Index": {
    bid: 7241.82,
    ask: 7243.26,
    previous: 7228.45,
    spread: 1.44,
  },
  "Volatility 100 Index": {
    bid: 9182.31,
    ask: 9184.12,
    previous: 9168.77,
    spread: 1.81,
  },
};

const positions = [
  {
    ticket: "8210451",
    symbol: "Volatility 25 Index",
    direction: "BUY",
    volume: 0.5,
    open: 3088.42,
    profit: 12.64,
  },
  {
    ticket: "8210478",
    symbol: "Volatility 75 Index",
    direction: "SELL",
    volume: 0.2,
    open: 7250.18,
    profit: -3.82,
  },
];

const initialHistory = [
  {
    id: "INS-20261221-001",
    symbol: "Volatility 25 Index",
    direction: "BUY",
    volume: 0.5,
    status: "EXECUTED",
    time: "2026-12-21 13:42:18",
    result: "Trade completed",
  },
  {
    id: "INS-20261221-002",
    symbol: "Volatility 75 Index",
    direction: "SELL",
    volume: 0.2,
    status: "EXECUTED",
    time: "2026-12-21 12:58:04",
    result: "Trade completed",
  },
  {
    id: "INS-20261221-003",
    symbol: "Volatility 25 Index",
    direction: "BUY",
    volume: 0.5,
    status: "REJECTED",
    time: "2026-12-21 11:36:51",
    result: "Sample rejected instruction",
  },
];

const money = (value: number, currency = "USD") =>
  `${value < 0 ? "-" : ""}${Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${currency}`;

const price = (value: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  });

function StatusDot({ color = "bg-emerald-400" }: { color?: string }) {
  return <span className={`h-2 w-2 rounded-full ${color}`} />;
}

function SectionCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-xl border border-white/[0.07] bg-[#111a29] p-5 ${className}`}
    >
      {children}
    </section>
  );
}

function SectionHeading({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="font-semibold">{title}</h3>
        {subtitle && (
          <p className="mt-1 text-xs text-slate-400">{subtitle}</p>
        )}
      </div>
      {action}
    </div>
  );
}

export default function Home() {
  const [symbol, setSymbol] = useState(DEFAULT_SYMBOL);
  const [refreshedAt, setRefreshedAt] = useState("Just now");
  const [refreshCount, setRefreshCount] = useState(0);
  const [history, setHistory] = useState(initialHistory);

  const market = marketData[symbol];
  const change = market.bid - market.previous;
  const changePercent = (change / market.previous) * 100;

  const watchlist = useMemo(
    () => Object.entries(marketData),
    []
  );

  function refreshSampleData() {
    setRefreshCount((count) => count + 1);
    setRefreshedAt(
      new Date().toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    );
  }

  function addSampleHistoryEntry() {
    const newEntry = {
      id: `INS-DEMO-${String(history.length + 1).padStart(3, "0")}`,
      symbol,
      direction: "BUY",
      volume: 0.5,
      status: "PENDING",
      time: new Date().toLocaleString("en-GB"),
      result: "Local preview instruction",
    };
    setHistory((current) => [newEntry, ...current].slice(0, 8));
  }

  return (
    <main className="min-h-screen bg-[#090e19] text-slate-100">
      <Sidebar />

      <section className="lg:ml-[250px]">
        <header className="sticky top-0 z-10 flex min-h-[76px] flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] bg-[#090e19]/95 px-5 py-3 backdrop-blur-xl md:px-8">
          <div>
            <p className="text-xs text-slate-500">Workspace / Overview</p>
            <h1 className="mt-1 text-lg font-semibold">Terminal Overview</h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={symbol}
              onChange={(event) => setSymbol(event.target.value)}
              aria-label="Active symbol"
              className="rounded-lg border border-white/10 bg-[#111a29] px-3 py-2 text-xs text-slate-200 outline-none focus:border-blue-500"
            >
              {Object.keys(marketData).map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>

            <div className="rounded-lg border border-amber-400/20 bg-amber-400/[0.07] px-3 py-2 text-[10px] font-semibold tracking-wide text-amber-400">
              DEMO ACCOUNT
            </div>
          </div>
        </header>

        <div className="space-y-6 p-5 md:p-8">
          {/* Overview status */}
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">
                Trading Terminal Overview
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Monitoring {symbol} · Account Currency: USD · Sample workspace
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#111a29] px-3 py-2 text-xs text-slate-300">
                <StatusDot color="bg-blue-400" />
                Local preview data
              </div>
              <button
                type="button"
                onClick={refreshSampleData}
                className="rounded-lg border border-white/10 bg-[#111a29] px-3 py-2 text-xs text-slate-300 transition hover:border-blue-400/40 hover:text-white"
              >
                Refresh sample
              </button>
            </div>
          </div>

          {/* Account overview cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <SectionCard>
              <p className="text-xs text-slate-400">Account Balance</p>
              <p className="mt-3 text-2xl font-semibold tracking-tight">
                {money(9998.86)}
              </p>
              <p className="mt-2 text-[11px] text-slate-500">
                Day start equity: {money(10000)}
              </p>
            </SectionCard>

            <SectionCard>
              <p className="text-xs text-slate-400">Equity & Floating P&amp;L</p>
              <p className="mt-3 text-2xl font-semibold tracking-tight">
                {money(10007.68)}
              </p>
              <p className="mt-2 text-[11px] text-emerald-400">
                Floating: +{money(8.82)}
              </p>
            </SectionCard>

            <SectionCard>
              <p className="text-xs text-slate-400">Margin</p>
              <p className="mt-3 text-2xl font-semibold tracking-tight">
                {money(9850.24)}
              </p>
              <p className="mt-2 text-[11px] text-slate-500">
                Free margin · Used (derived): {money(157.44)}
              </p>
            </SectionCard>

            <SectionCard>
              <p className="text-xs text-slate-400">Today&apos;s P&amp;L &amp; Activity</p>
              <p className="mt-3 text-2xl font-semibold tracking-tight text-emerald-400">
                +{money(7.68)}
              </p>
              <p className="mt-2 text-[11px] text-slate-500">
                3 trades today · 2 open
              </p>
            </SectionCard>
          </div>

          {/* Market overview and account status */}
          <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
            <SectionCard>
              <SectionHeading
                title="Market Overview"
                subtitle={`${symbol} · Sample tick & latest M15 candle`}
                action={
                  <Link
                    href="/market"
                    className="rounded-md border border-white/10 px-3 py-1.5 text-xs text-blue-400 hover:bg-white/[0.04]"
                  >
                    Open Market Chart
                  </Link>
                }
              />

              <div className="mt-5 grid gap-4 sm:grid-cols-3">
                <div className="rounded-lg border border-white/[0.06] bg-[#0c1422] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-slate-400">Bid / Ask</p>
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400">
                      Sample
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-lg font-semibold text-white">
                    {price(market.bid)} / {price(market.ask)}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Sample market quote
                  </p>
                </div>

                <div className="rounded-lg border border-white/[0.06] bg-[#0c1422] p-4">
                  <p className="text-xs text-slate-400">Latest M15 Close</p>
                  <p className="mt-2 font-mono text-lg font-semibold text-white">
                    {price(market.bid)}
                  </p>
                  <p
                    className={`mt-1 text-[11px] ${
                      change >= 0 ? "text-emerald-400" : "text-red-400"
                    }`}
                  >
                    {change >= 0 ? "+" : ""}
                    {changePercent.toFixed(2)}% vs previous M15
                  </p>
                </div>

                <div className="rounded-lg border border-white/[0.06] bg-[#0c1422] p-4">
                  <p className="text-xs text-slate-400">Spread (Price)</p>
                  <p className="mt-2 font-mono text-lg font-semibold text-white">
                    {market.spread.toFixed(3)}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Indicative sample spread
                  </p>
                </div>
              </div>
            </SectionCard>

            <SectionCard>
              <h3 className="font-semibold">Account &amp; Strategy Status</h3>
              <p className="mt-1 text-xs text-slate-400">
                Read-only account and strategy summary
              </p>

              <div className="mt-5 space-y-3 rounded-lg border border-white/[0.07] bg-[#0c1422] p-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Account mode</span>
                  <span className="font-medium text-slate-200">DEMO</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Trading permission</span>
                  <span className="font-medium text-emerald-400">
                    Enabled in sample
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Data source</span>
                  <span className="font-medium text-blue-400">Local sample</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Configured strategy</span>
                  <span className="text-slate-200">Multi-timeframe SMC</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Automated loop</span>
                  <span className="text-amber-300">Not running</span>
                </div>
              </div>
            </SectionCard>
          </div>

          {/* Open positions and market ticks */}
          <div className="grid gap-5 xl:grid-cols-2">
            <SectionCard>
              <SectionHeading
                title="Open MT5 Positions"
                subtitle="Illustrative positions for the interface preview"
                action={
                  <span className="text-xs text-slate-400">
                    {positions.length} open
                  </span>
                }
              />

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[500px] text-left text-xs">
                  <thead className="border-b border-white/[0.07] text-slate-400">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Ticket</th>
                      <th className="py-2 pr-3 font-medium">Symbol</th>
                      <th className="py-2 pr-3 font-medium">Dir</th>
                      <th className="py-2 pr-3 font-medium">Vol</th>
                      <th className="py-2 pr-3 font-medium">Open</th>
                      <th className="py-2 font-medium">Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {positions.map((position) => (
                      <tr key={position.ticket}>
                        <td className="py-2.5 pr-3 font-mono text-slate-300">
                          {position.ticket}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-200">
                          {position.symbol}
                        </td>
                        <td
                          className={`py-2.5 pr-3 ${
                            position.direction === "BUY"
                              ? "text-emerald-400"
                              : "text-red-400"
                          }`}
                        >
                          {position.direction}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-300">
                          {position.volume.toFixed(2)}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-slate-300">
                          {price(position.open)}
                        </td>
                        <td
                          className={`py-2.5 font-medium ${
                            position.profit >= 0
                              ? "text-emerald-400"
                              : "text-red-400"
                          }`}
                        >
                          {money(position.profit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>

            <SectionCard>
              <SectionHeading
                title="Market Ticks"
                subtitle="Sample prices across the synthetic indices watchlist"
                action={
                  <span className="text-xs text-slate-400">
                    {watchlist.length} symbols
                  </span>
                }
              />

              <div className="mt-4 space-y-3">
                {watchlist.map(([name, item]) => (
                  <button
                    type="button"
                    key={name}
                    onClick={() => setSymbol(name)}
                    className={`flex w-full items-center justify-between border-b border-white/[0.05] pb-3 text-left last:border-0 last:pb-0 ${
                      symbol === name ? "rounded-md bg-blue-500/[0.06] px-2" : ""
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-slate-200">
                          {name}
                        </p>
                        {symbol === name && (
                          <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] text-blue-400">
                            Selected
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Local sample quote
                      </p>
                    </div>
                    <div className="text-right font-mono text-xs">
                      <p className="text-slate-200">Bid {price(item.bid)}</p>
                      <p className="mt-0.5 text-slate-400">
                        Ask {price(item.ask)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </SectionCard>
          </div>

          {/* Recent execution history */}
          <SectionCard>
            <SectionHeading
              title="Recent Execution Instructions"
              subtitle="Illustrative instruction history · Local preview only"
              action={
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={addSampleHistoryEntry}
                    className="rounded-md border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/[0.04]"
                  >
                    Add sample entry
                  </button>
                  <Link
                    href="/history"
                    className="text-xs text-blue-400 hover:underline"
                  >
                    View full history
                  </Link>
                </div>
              }
            />

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead className="border-b border-white/[0.07] text-slate-400">
                  <tr>
                    <th className="py-2.5 pr-4 font-medium">Symbol</th>
                    <th className="py-2.5 pr-4 font-medium">Direction</th>
                    <th className="py-2.5 pr-4 font-medium">Volume</th>
                    <th className="py-2.5 pr-4 font-medium">Status</th>
                    <th className="py-2.5 pr-4 font-medium">Timestamp</th>
                    <th className="py-2.5 font-medium">Execution Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {history.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-4 text-slate-200">
                        {item.symbol}
                      </td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`rounded px-2 py-0.5 font-medium ${
                            item.direction === "BUY"
                              ? "bg-emerald-500/15 text-emerald-400"
                              : "bg-red-500/15 text-red-400"
                          }`}
                        >
                          {item.direction}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-slate-300">
                        {item.volume.toFixed(2)}
                      </td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`rounded px-2 py-0.5 font-medium ${
                            item.status === "EXECUTED"
                              ? "bg-emerald-500/15 text-emerald-400"
                              : item.status === "REJECTED"
                                ? "bg-red-500/15 text-red-400"
                                : "bg-white/10 text-slate-300"
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-slate-400">
                        {item.time}
                      </td>
                      <td className="py-2.5 text-slate-300">{item.result}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <p className="text-center text-[11px] text-slate-600">
            Sample workspace · Refreshes and table interactions are local to this page
            · Refresh #{refreshCount} · Last refreshed: {refreshedAt}
          </p>
        </div>
      </section>
    </main>
  );
}
EOF

echo "Phase 1 files written."
echo "Running production build..."
npm run build
