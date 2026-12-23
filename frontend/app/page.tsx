"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import Sidebar from "./components/Sidebar";

const DEFAULT_SYMBOL = "Volatility 25 Index";

type Mt5Account = {
  login: string | number;
  name: string;
  server: string;
  company: string;
  currency: string;
  leverage: number;
  balance: number;
  equity: number;
  profit: number;
  margin: number;
  free_margin: number;
  margin_level: number;
  daily_pnl: number;
};

type Mt5Position = {
  ticket: string | number;
  symbol: string;
  type: number;
  volume: number;
  open_price: number;
  current_price: number;
  stop_loss: number;
  take_profit: number;
  profit: number;
  swap: number;
  time: string;
};

type Mt5Quote = {
  symbol: string;
  bid: number;
  ask: number;
  last: number;
  spread: number;
  time: string;
};

type Mt5Snapshot = {
  connected: boolean;
  received_at: string | null;
  data: {
    account: Mt5Account;
    positions: Mt5Position[];
    quotes: Mt5Quote[];
  } | null;
};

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
  const [refreshedAt, setRefreshedAt] = useState("Waiting for MT5");
  const [refreshCount, setRefreshCount] = useState(0);
  const [history, setHistory] = useState(initialHistory);
  const [snapshot, setSnapshot] = useState<Mt5Snapshot | null>(null);
  const [connectionError, setConnectionError] = useState(false);

  const refreshLiveData = useCallback(async () => {
    try {
      const response = await fetch(
        "http://127.0.0.1:8000/api/mt5/snapshot",
        { cache: "no-store" }
      );

      if (!response.ok) {
        throw new Error(`MT5 API returned HTTP ${response.status}`);
      }

      const result: Mt5Snapshot = await response.json();

      setSnapshot(result);
      setConnectionError(!result.connected);

      if (result.connected) {
        setRefreshCount((count) => count + 1);
        setRefreshedAt(
          new Date().toLocaleTimeString("en-GB", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          })
        );
      }
    } catch {
      setConnectionError(true);
    }
  }, []);

  useEffect(() => {
    void refreshLiveData();

    const interval = window.setInterval(() => {
      void refreshLiveData();
    }, 2000);

    return () => window.clearInterval(interval);
  }, [refreshLiveData]);

  const account = snapshot?.connected ? snapshot.data?.account : undefined;
  const positions = snapshot?.connected
    ? snapshot.data?.positions ?? []
    : [];
  const quotes = snapshot?.connected
    ? snapshot.data?.quotes ?? []
    : [];

  const market = quotes.find((quote) => quote.symbol === symbol);
  const watchlist = quotes.filter(
    (quote, index) => index < 8 || quote.symbol === symbol
  ).slice(0, 9);

  const currency = account?.currency ?? "USD";
  const latestPrice = market
    ? market.last > 0
      ? market.last
      : market.bid
    : null;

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
              {quotes.length > 0 ? quotes.map((item) => (
                <option key={item.symbol} value={item.symbol}>{item.symbol}</option>
              )) : (
                <option value={symbol}>{symbol}</option>
              )}
            </select>

            <div className="rounded-lg border border-amber-400/20 bg-amber-400/[0.07] px-3 py-2 text-[10px] font-semibold tracking-wide text-amber-400">
              {account?.server ?? "MT5 DISCONNECTED"}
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
                Monitoring {symbol} · Account Currency: {currency} · {account?.server ?? "Waiting for MT5"}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#111a29] px-3 py-2 text-xs text-slate-300">
                <StatusDot color={snapshot?.connected && !connectionError ? "bg-emerald-400" : "bg-red-400"} />
                {snapshot?.connected && !connectionError
                  ? "MT5 Connected · Live data"
                  : "MT5 Disconnected"}
              </div>
              <button
                type="button"
                onClick={() => void refreshLiveData()}
                className="rounded-lg border border-white/10 bg-[#111a29] px-3 py-2 text-xs text-slate-300 transition hover:border-blue-400/40 hover:text-white"
              >
                Refresh data
              </button>
            </div>
          </div>

          {/* Account overview cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <SectionCard>
              <p className="text-xs text-slate-400">Account Balance</p>
              <p className="mt-3 text-2xl font-semibold tracking-tight">
                {account ? money(account.balance, currency) : "—"}
              </p>
              <p className="mt-2 text-[11px] text-slate-500">
                Login: {account?.login ?? "Unavailable"}
              </p>
            </SectionCard>

            <SectionCard>
              <p className="text-xs text-slate-400">Equity</p>
              <p className="mt-3 text-2xl font-semibold tracking-tight">
                {account ? money(account.equity, currency) : "—"}
              </p>
              <div className="mt-3 border-t border-white/[0.07] pt-3">
                <p className="text-[11px] text-slate-400">Total Open Trade Profit / Loss</p>
                <p className={`mt-1 text-xl font-semibold tracking-tight ${
                  (account?.profit ?? 0) >= 0
                    ? "text-emerald-400"
                    : "text-red-400"
                }`}>
                  {account ? money(account.profit, currency) : "—"}
                </p>
                <p className="mt-1 text-[10px] text-slate-500">
                  Combined floating P&amp;L across open positions
                </p>
              </div>
            </SectionCard>

            <SectionCard>
              <p className="text-xs text-slate-400">Margin</p>
              <p className="mt-3 text-2xl font-semibold tracking-tight">
                {account ? money(account.margin, currency) : "—"}
              </p>
              <p className="mt-2 text-[11px] text-slate-500">
                Free margin: {account ? money(account.free_margin, currency) : "—"}
              </p>
            </SectionCard>

            <SectionCard>
              <p className="text-xs text-slate-400">Today&apos;s P&amp;L &amp; Activity</p>
              <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-300">
                Not verified
              </p>
              <p className="mt-2 text-[11px] text-slate-500">
                {positions.length} open positions · Daily deal history not connected
              </p>
            </SectionCard>
          </div>

          {/* Market overview and account status */}
          <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
            <SectionCard>
              <SectionHeading
                title="Market Overview"
                subtitle={`${symbol} · Live MT5 quote`}
                action={
                  <Link
                    href={`/market?symbol=${encodeURIComponent(symbol)}`}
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
                      {market ? "MT5" : "Unavailable"}
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-lg font-semibold text-white">
                    {market ? `${latestPrice !== null ? price(latestPrice) : "—"} / ${price(market.ask)}` : "—"}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {market ? `Quote time: ${market.time}` : "Waiting for selected instrument quote"}
                  </p>
                </div>

                <div className="rounded-lg border border-white/[0.06] bg-[#0c1422] p-4">
                  <p className="text-xs text-slate-400">Last / Bid Price</p>
                  <p className="mt-2 font-mono text-lg font-semibold text-white">
                    {market ? price(market.bid) : "—"}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {market ? `MT5 quote · ${market.time}` : "No quote available"}
                  </p>
                </div>

                <div className="rounded-lg border border-white/[0.06] bg-[#0c1422] p-4">
                  <p className="text-xs text-slate-400">Spread (Price)</p>
                  <p className="mt-2 font-mono text-lg font-semibold text-white">
                    {market ? market.spread.toFixed(5) : "—"}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Reported MT5 spread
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
                  <span className="font-medium text-slate-200">{account?.server ?? "Unavailable"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Trading permission</span>
                  <span className="font-medium text-slate-400">
                    Not provided by read-only feed
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Data source</span>
                  <span className="font-medium text-blue-400">{account ? "MetaTrader 5" : "Unavailable"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Configured strategy</span>
                  <span className="text-slate-200">Managed on Strategies page</span>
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
                subtitle="Live open positions reported by MetaTrader 5"
                action={
                  <span className="text-xs text-slate-400">
                    {positions.length} open
                  </span>
                }
              />

              <div className="mt-4 max-h-[320px] overflow-auto">
                <table className="w-full min-w-[500px] text-left text-xs">
                  <thead className="sticky top-0 z-[1] border-b border-white/[0.07] bg-[#111a29] text-slate-400">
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
                            position.type === 0
                              ? "text-emerald-400"
                              : "text-red-400"
                          }`}
                        >
                          {position.type === 0 ? "BUY" : "SELL"}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-300">
                          {position.volume.toFixed(2)}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-slate-300">
                          {price(position.open_price)}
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
                subtitle="Live MT5 quotes · Showing up to 9 instruments"
                action={
                  <span className="text-xs text-slate-400">
                    {quotes.length} symbols
                  </span>
                }
              />

              <div className="mt-4 max-h-[320px] space-y-3 overflow-y-auto pr-2">
                {watchlist.map((item) => (
                  <button
                    type="button"
                    key={item.symbol}
                    onClick={() => setSymbol(item.symbol)}
                    className={`flex w-full items-center justify-between border-b border-white/[0.05] pb-3 text-left last:border-0 last:pb-0 ${
                      symbol === item.symbol ? "rounded-md bg-blue-500/[0.06] px-2" : ""
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-slate-200">
                          {item.symbol}
                        </p>
                        {symbol === item.symbol && (
                          <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] text-blue-400">
                            Selected
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        MT5 quote · {item.time}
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
            Read-only MT5 data · Auto-refresh every 2 seconds
            · Successful refreshes: {refreshCount} · Last checked: {refreshedAt}
          </p>
        </div>
      </section>
    </main>
  );
}
