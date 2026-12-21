#!/bin/bash
set -e

echo "Starting Phase 2 — Trade page"

if [ ! -f "app/components/Sidebar.tsx" ]; then
  echo "ERROR: app/components/Sidebar.tsx was not found."
  echo "Phase 1 must be present before continuing."
  exit 1
fi

if [ -f "app/trade/page.tsx" ]; then
  echo "ERROR: app/trade/page.tsx already exists."
  echo "Stopping to avoid overwriting an existing page."
  exit 1
fi

mkdir -p app/trade

cat > app/trade/page.tsx <<'PAGE'
"use client";

import { useEffect, useState } from "react";
import Sidebar from "../components/Sidebar";

const SYMBOLS = [
  "Volatility 10 Index",
  "Volatility 25 Index",
  "Volatility 50 Index",
  "Volatility 75 Index",
  "Volatility 100 Index",
];

const ACCOUNT = {
  balance: 9998.86,
  equity: 10024.36,
  usedMargin: 125.5,
  freeMargin: 9898.86,
  dailyPnl: 24.36,
  currency: "USD",
};

const MARKET_DATA: Record<
  string,
  { bid: number; ask: number; spread: number }
> = {
  "Volatility 10 Index": { bid: 1245.321, ask: 1245.421, spread: 0.1 },
  "Volatility 25 Index": { bid: 3092.452, ask: 3093.405, spread: 0.953 },
  "Volatility 50 Index": { bid: 5124.672, ask: 5125.172, spread: 0.5 },
  "Volatility 75 Index": { bid: 6842.125, ask: 6843.125, spread: 1.0 },
  "Volatility 100 Index": { bid: 8921.45, ask: 8922.45, spread: 1.0 },
};

const POSITIONS = [
  {
    ticket: "SIM-10241",
    symbol: "Volatility 25 Index",
    direction: "BUY",
    volume: 0.5,
    entry: 3088.452,
    current: 3092.452,
    sl: 3078.452,
    tp: 3108.452,
    profit: 18.5,
    opened: "2026-12-21 10:32:15",
  },
  {
    ticket: "SIM-10242",
    symbol: "Volatility 25 Index",
    direction: "SELL",
    volume: 0.5,
    entry: 3095.405,
    current: 3093.405,
    sl: 3105.405,
    tp: 3075.405,
    profit: 7.0,
    opened: "2026-12-21 11:14:08",
  },
];

const EXECUTION_HISTORY = [
  {
    id: "SIM-EXEC-0042",
    symbol: "Volatility 25 Index",
    direction: "BUY",
    volume: 0.5,
    status: "SIMULATED",
    details: "Sample execution record — no broker request sent.",
    timestamp: "2026-12-21 10:32:15",
  },
  {
    id: "SIM-EXEC-0041",
    symbol: "Volatility 25 Index",
    direction: "SELL",
    volume: 0.5,
    status: "SIMULATED",
    details: "Sample execution record — no broker request sent.",
    timestamp: "2026-12-21 09:48:21",
  },
  {
    id: "SIM-EXEC-0040",
    symbol: "Volatility 50 Index",
    direction: "BUY",
    volume: 1.0,
    status: "SIMULATED",
    details: "Sample execution record — no broker request sent.",
    timestamp: "2026-12-20 16:22:04",
  },
];

function formatNumber(value: number, decimals = 2) {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatCurrency(value: number, currency = "USD") {
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${sign}${formatNumber(Math.abs(value))} ${currency}`;
}

function formatPrice(value: number) {
  return value.toFixed(3);
}

function pnlClass(value: number) {
  if (value > 0) return "text-emerald-300";
  if (value < 0) return "text-rose-300";
  return "text-white";
}

function MetricCard({
  label,
  value,
  valueClass = "text-white",
  description,
}: {
  label: string;
  value: string;
  valueClass?: string;
  description?: string;
}) {
  return (
    <div className="rounded-lg border border-slate-800 bg-[#0a101d] p-3.5">
      <div className="text-xs text-slate-400">{label}</div>
      <div className={`mt-1 text-lg font-semibold font-mono ${valueClass}`}>
        {value}
      </div>
      {description && (
        <div className="mt-1 text-[11px] text-slate-500">{description}</div>
      )}
    </div>
  );
}

export default function TradePage() {
  const [selectedSymbol, setSelectedSymbol] = useState("Volatility 25 Index");
  const [isMonitoring, setIsMonitoring] = useState(true);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [lastUpdatedMs, setLastUpdatedMs] = useState<number | null>(null);

  useEffect(() => {
    const initialTime = Date.now();
    setNowMs(initialTime);
    setLastUpdatedMs(initialTime);

    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => window.clearInterval(interval);
  }, []);

  const market = MARKET_DATA[selectedSymbol];
  const floatingPnl = ACCOUNT.equity - ACCOUNT.balance;

  const formatAge = (timestamp: number | null) => {
    if (timestamp === null || nowMs === null) return "—";
    const seconds = Math.max(0, Math.floor((nowMs - timestamp) / 1000));
    if (seconds < 60) return `${seconds}s ago`;
    return `${Math.floor(seconds / 60)}m ${seconds % 60}s ago`;
  };

  const handleRefresh = () => {
    const current = Date.now();
    setNowMs(current);
    setLastUpdatedMs(current);
  };

  const displayDate = nowMs
    ? new Date(nowMs).toLocaleString()
    : "Loading...";

  return (
    <div className="min-h-screen bg-[#0a101d] text-slate-100 flex">
      <Sidebar />

      <main className="flex-1 ml-[250px] p-6 lg:p-8 max-w-[1600px]">
        {/* Page header */}
        <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-6 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold tracking-tight text-white">
                Trade Account Monitor
              </h1>

              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
                DEMO SAMPLE
              </span>

              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  isMonitoring
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-slate-800 text-slate-300 border-slate-700"
                }`}
              >
                {isMonitoring ? "Monitoring Active" : "Monitoring Stopped"}
              </span>

              <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-500/10 text-blue-300 border border-blue-500/25">
                Monitoring Only
              </span>
            </div>

            <p className="text-sm text-slate-400 mt-1">
              Account balances, open positions, market quotes, and recent
              execution activity.
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <label htmlFor="symbol-select" className="text-xs text-slate-400">
                Symbol
              </label>
              <select
                id="symbol-select"
                value={selectedSymbol}
                onChange={(event) => setSelectedSymbol(event.target.value)}
                className="rounded-lg border border-slate-700 bg-[#111827] px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500"
              >
                {SYMBOLS.map((symbol) => (
                  <option key={symbol} value={symbol}>
                    {symbol}
                  </option>
                ))}
              </select>
            </div>

            <div className="text-xs text-slate-400">
              {lastUpdatedMs
                ? `Updated ${formatAge(lastUpdatedMs)}`
                : "Not updated yet"}
            </div>

            <button
              type="button"
              onClick={handleRefresh}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600/20 text-blue-300 border border-blue-500/40 hover:bg-blue-600/30 transition"
            >
              Refresh Sample
            </button>

            {isMonitoring ? (
              <button
                type="button"
                onClick={() => setIsMonitoring(false)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600/20 text-rose-300 border border-rose-500/40 hover:bg-rose-600/30 transition"
              >
                Stop Monitoring
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsMonitoring(true)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-500 transition"
              >
                Start Monitoring
              </button>
            )}
          </div>
        </header>

        {/* Sample data notice */}
        <div className="mt-4 rounded-xl border border-blue-500/25 bg-blue-500/10 p-3.5 text-xs text-blue-200">
          Preview mode: all figures and records on this page are sample data.
          No live account, market feed, MT5 connection, or trade execution is
          active.
        </div>

        {/* Account overview */}
        <section className="mt-6 rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">
                Account Overview
              </h2>
              <p className="text-xs text-slate-400">
                Currency:{" "}
                <span className="text-slate-200 font-medium">
                  {ACCOUNT.currency}
                </span>
                {" · "}
                Trading:{" "}
                <span className="text-emerald-300 font-medium">
                  Sample account
                </span>
              </p>
            </div>
            <span className="text-xs text-slate-500">Demo account preview</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <MetricCard
              label="Balance"
              value={`${formatNumber(ACCOUNT.balance)} ${ACCOUNT.currency}`}
            />
            <MetricCard
              label="Equity"
              value={`${formatNumber(ACCOUNT.equity)} ${ACCOUNT.currency}`}
            />
            <MetricCard
              label="Floating P/L"
              value={formatCurrency(floatingPnl, ACCOUNT.currency)}
              valueClass={pnlClass(floatingPnl)}
            />
            <MetricCard
              label="Used Margin"
              value={`${formatNumber(ACCOUNT.usedMargin)} ${ACCOUNT.currency}`}
            />
            <MetricCard
              label="Free Margin"
              value={`${formatNumber(ACCOUNT.freeMargin)} ${ACCOUNT.currency}`}
            />
            <MetricCard
              label="Daily P/L"
              value={formatCurrency(ACCOUNT.dailyPnl, ACCOUNT.currency)}
              valueClass={pnlClass(ACCOUNT.dailyPnl)}
            />
          </div>
        </section>

        {/* Market and connection status */}
        <section className="mt-6 rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">
                Market &amp; Connection Status — {selectedSymbol}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Illustrative quote values for the selected symbol.
              </p>
            </div>
            <span className="text-xs text-blue-300">Sample feed</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <MetricCard
              label="Bid"
              value={formatPrice(market.bid)}
              valueClass="text-emerald-300"
            />
            <MetricCard
              label="Ask"
              value={formatPrice(market.ask)}
              valueClass="text-rose-300"
            />
            <MetricCard
              label="Spread"
              value={formatPrice(market.spread)}
            />
            <MetricCard
              label="Tick Freshness"
              value="Sample"
              valueClass="text-emerald-300"
              description="Not a live market tick"
            />
            <MetricCard
              label="Backend API"
              value="Not connected"
              valueClass="text-slate-400"
            />
            <MetricCard
              label="MT5 Account Data"
              value="Sample data"
              valueClass="text-blue-300"
            />
          </div>
        </section>

        {/* Open positions */}
        <section className="mt-6 rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Open Positions ({POSITIONS.length})
              </h2>
              <p className="text-xs text-slate-400">
                Illustrative positions for the account-monitoring preview.
              </p>
            </div>

            <div className="text-sm font-mono">
              <span className="text-slate-400 mr-2">
                Total Floating P/L:
              </span>
              <span className={`font-semibold ${pnlClass(floatingPnl)}`}>
                {formatCurrency(floatingPnl, ACCOUNT.currency)}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[1050px]">
              <thead className="border-b border-slate-800 text-slate-400 uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 pr-3">Symbol</th>
                  <th className="py-2.5 pr-3">Direction</th>
                  <th className="py-2.5 pr-3">Volume</th>
                  <th className="py-2.5 pr-3">Entry Price</th>
                  <th className="py-2.5 pr-3">Current Price</th>
                  <th className="py-2.5 pr-3">Stop Loss</th>
                  <th className="py-2.5 pr-3">Take Profit</th>
                  <th className="py-2.5 pr-3 text-right">Floating P/L</th>
                  <th className="py-2.5 text-right">Opened</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-800/70">
                {POSITIONS.map((position) => (
                  <tr
                    key={position.ticket}
                    className="text-slate-200 hover:bg-slate-900/40"
                  >
                    <td className="py-3 pr-3 font-medium text-white">
                      {position.symbol}
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          position.direction === "BUY"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {position.direction}
                      </span>
                    </td>
                    <td className="py-3 pr-3 font-mono">
                      {position.volume.toFixed(2)} lot
                    </td>
                    <td className="py-3 pr-3 font-mono">
                      {formatPrice(position.entry)}
                    </td>
                    <td className="py-3 pr-3 font-mono">
                      {formatPrice(position.current)}
                    </td>
                    <td className="py-3 pr-3 font-mono text-rose-300/90">
                      {formatPrice(position.sl)}
                    </td>
                    <td className="py-3 pr-3 font-mono text-emerald-300/90">
                      {formatPrice(position.tp)}
                    </td>
                    <td
                      className={`py-3 pr-3 text-right font-mono font-semibold ${pnlClass(
                        position.profit
                      )}`}
                    >
                      {formatCurrency(position.profit, ACCOUNT.currency)}
                    </td>
                    <td className="py-3 text-right text-slate-400 whitespace-nowrap">
                      {position.opened}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Recent execution activity */}
        <section className="mt-6 rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Recent Execution Activity
            </h2>
            <p className="text-xs text-slate-400">
              Sample instruction records. This is not a closed-trade profit
              and loss ledger.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[750px]">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Symbol</th>
                  <th className="py-2 pr-3">Direction</th>
                  <th className="py-2 pr-3">Volume</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Details</th>
                  <th className="py-2 text-right">Timestamp</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-800/70">
                {EXECUTION_HISTORY.map((item) => (
                  <tr key={item.id} className="text-slate-200">
                    <td className="py-2.5 pr-3 font-medium">
                      {item.symbol}
                    </td>
                    <td className="py-2.5 pr-3">{item.direction}</td>
                    <td className="py-2.5 pr-3 font-mono">
                      {item.volume.toFixed(2)} lot
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="px-1.5 py-0.5 rounded text-[11px] font-semibold bg-blue-500/15 text-blue-300">
                        {item.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-400 max-w-[300px]">
                      {item.details}
                    </td>
                    <td className="py-2.5 text-right text-slate-400 whitespace-nowrap">
                      {item.timestamp}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="mt-5 text-right text-[11px] text-slate-500">
          Local preview · Last refreshed: {displayDate}
        </div>
      </main>
    </div>
  );
}
PAGE

echo ""
echo "Phase 2 Trade page created successfully."
echo "Created: app/trade/page.tsx"
echo "No existing files were modified."
