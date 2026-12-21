#!/bin/bash
set -e

echo "Starting Phase 4 — Backtesting page"

if [ ! -f "app/components/Sidebar.tsx" ]; then
  echo "ERROR: Sidebar component not found. Check that the earlier phases are present."
  exit 1
fi

if [ -f "app/backtesting/page.tsx" ]; then
  echo "ERROR: app/backtesting/page.tsx already exists."
  echo "Stopping to avoid overwriting an existing page."
  exit 1
fi

mkdir -p app/backtesting

cat > app/backtesting/page.tsx <<'PAGE'
"use client";

import { useMemo, useState } from "react";
import Sidebar from "../components/Sidebar";

const strategies = [
  { id: "ema_flow", name: "EMA Flow" },
  { id: "indicator_ema_crossover", name: "Indicator EMA Crossover" },
  { id: "smc", name: "Smart Money Concepts (SMC)" },
];

const symbols = [
  "Volatility 10 Index",
  "Volatility 25 Index",
  "Volatility 50 Index",
  "Volatility 75 Index",
  "Volatility 100 Index",
];

const sampleTrades = [
  { id: "BT-0048", direction: "BUY", volume: 0.5, entry: 3092.452, sl: 3082.452, tp: 3112.452, exit: 3112.452, pnl: 20.00, status: "TAKE_PROFIT", date: "2026-12-18 09:15" },
  { id: "BT-0047", direction: "SELL", volume: 0.5, entry: 3105.200, sl: 3115.200, tp: 3085.200, exit: 3115.200, pnl: -10.00, status: "STOP_LOSS", date: "2026-12-18 08:45" },
  { id: "BT-0046", direction: "BUY", volume: 0.5, entry: 3080.100, sl: 3070.100, tp: 3100.100, exit: 3100.100, pnl: 20.00, status: "TAKE_PROFIT", date: "2026-12-17 15:30" },
  { id: "BT-0045", direction: "SELL", volume: 0.5, entry: 3110.500, sl: 3120.500, tp: 3090.500, exit: 3090.500, pnl: 20.00, status: "TAKE_PROFIT", date: "2026-12-17 11:00" },
  { id: "BT-0044", direction: "BUY", volume: 0.5, entry: 3075.000, sl: 3065.000, tp: 3095.000, exit: 3065.000, pnl: -10.00, status: "STOP_LOSS", date: "2026-12-16 13:15" },
];

const candles = [
  [3090, 3096, 3086, 3094], [3094, 3100, 3091, 3098],
  [3098, 3102, 3092, 3093], [3093, 3097, 3087, 3089],
  [3089, 3095, 3085, 3092], [3092, 3101, 3090, 3099],
  [3099, 3105, 3096, 3103], [3103, 3107, 3097, 3100],
  [3100, 3104, 3092, 3094], [3094, 3100, 3090, 3098],
  [3098, 3108, 3096, 3106], [3106, 3112, 3101, 3109],
  [3109, 3114, 3104, 3106], [3106, 3110, 3098, 3100],
  [3100, 3105, 3095, 3097], [3097, 3104, 3093, 3102],
  [3102, 3110, 3099, 3107], [3107, 3113, 3103, 3111],
  [3111, 3115, 3105, 3108], [3108, 3112, 3100, 3103],
  [3103, 3108, 3097, 3105], [3105, 3112, 3102, 3109],
  [3109, 3116, 3106, 3113], [3113, 3118, 3108, 3115],
];

type Trade = typeof sampleTrades[number];
type TradeTab = "closed" | "open" | "pending" | "rejected";

function money(value: number) {
  return `${value < 0 ? "-" : ""}$${Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-2 block text-sm text-gray-400">{label}</label>
      {children}
    </div>
  );
}

const inputClass =
  "w-full rounded-lg border border-white/10 bg-[#080d18] px-3 py-3 text-sm text-white outline-none focus:border-blue-500";

function Metric({
  label,
  value,
  note,
  color = "text-white",
}: {
  label: string;
  value: string;
  note: string;
  color?: string;
}) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#101827] p-5">
      <p className="text-sm text-gray-400">{label}</p>
      <p className={`mt-3 text-2xl font-semibold ${color}`}>{value}</p>
      <p className="mt-2 text-xs text-gray-500">{note}</p>
    </div>
  );
}

function ReplayChart() {
  const min = 3080;
  const max = 3122;
  const chartHeight = 270;
  const y = (price: number) => 12 + ((max - price) / (max - min)) * chartHeight;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox="0 0 1000 320"
        className="min-w-[700px] w-full"
        role="img"
        aria-label="Illustrative sample candlestick replay chart"
      >
        {[3080, 3090, 3100, 3110, 3120].map((price) => (
          <g key={price}>
            <line x1="0" x2="950" y1={y(price)} y2={y(price)} stroke="#263449" strokeDasharray="3 5" />
            <text x="960" y={y(price) + 4} fill="#94a3b8" fontSize="11">{price}</text>
          </g>
        ))}
        {candles.map((candle, index) => {
          const [open, high, low, close] = candle;
          const x = 15 + index * 39;
          const bullish = close >= open;
          const color = bullish ? "#10b981" : "#ef4444";
          const bodyTop = y(Math.max(open, close));
          const bodyHeight = Math.max(3, Math.abs(y(open) - y(close)));

          return (
            <g key={index}>
              <line x1={x + 9} x2={x + 9} y1={y(high)} y2={y(low)} stroke={color} strokeWidth="1.5" />
              <rect x={x + 3} y={bodyTop} width="12" height={bodyHeight} fill={color} rx="1" />
            </g>
          );
        })}
        <path d={`M ${15 + 5 * 39} ${y(3092)} L ${15 + 5 * 39} 300`} stroke="#3b82f6" strokeDasharray="4 4" />
        <text x="15" y="312" fill="#64748b" fontSize="10">Sample historical candles · Illustrative only</text>
      </svg>
    </div>
  );
}

export default function BacktestingPage() {
  const [strategy, setStrategy] = useState("ema_flow");
  const [symbol, setSymbol] = useState("Volatility 25 Index");
  const [entryTimeframe, setEntryTimeframe] = useState("M5");
  const [rangeFilter, setRangeFilter] = useState("BASELINE");
  const [startDate, setStartDate] = useState("2026-12-01");
  const [endDate, setEndDate] = useState("2026-12-20");
  const [initialBalance, setInitialBalance] = useState("10000");
  const [sizingMode, setSizingMode] = useState("RISK_BASED");
  const [fixedLot, setFixedLot] = useState("0.5");
  const [riskPerTrade, setRiskPerTrade] = useState("1");
  const [riskReward, setRiskReward] = useState("2");
  const [maxDailyLoss, setMaxDailyLoss] = useState("3");
  const [maxOpenTrades, setMaxOpenTrades] = useState("2");
  const [maxTradesPerDay, setMaxTradesPerDay] = useState("5");
  const [commission, setCommission] = useState("0");
  const [hasResults, setHasResults] = useState(false);
  const [activeTab, setActiveTab] = useState<TradeTab>("closed");
  const [selectedTrade, setSelectedTrade] = useState<Trade | null>(null);

  const strategyName = strategies.find((item) => item.id === strategy)?.name ?? strategy;

  const activeTrades = useMemo(() => {
    if (activeTab === "closed") return hasResults ? sampleTrades : [];
    return [];
  }, [activeTab, hasResults]);

  const handlePreview = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!startDate || !endDate || startDate > endDate) return;
    setHasResults(true);
    setActiveTab("closed");
    setSelectedTrade(null);
  };

  return (
    <div className="min-h-screen bg-[#0a101d] text-slate-100">
      <Sidebar />
      <main className="ml-0 min-h-screen p-5 lg:ml-[250px] lg:p-8">
        <div className="mx-auto max-w-[1600px] space-y-6">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.07] pb-6">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-bold tracking-tight text-white">Backtesting</h1>
                <span className="rounded border border-blue-500/30 bg-blue-500/10 px-2 py-1 text-xs font-medium text-blue-300">PREVIEW MODE</span>
              </div>
              <p className="mt-2 text-sm text-gray-400">
                Configure historical strategy tests and inspect simulated performance.
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-[#101827] px-4 py-3 text-xs text-gray-400">
              Historical simulation workspace
            </div>
          </header>

          <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.07] p-4 text-sm text-amber-200">
            Frontend preview only. The figures, candles and trade records are illustrative sample data.
            No historical dataset is loaded and no actual strategy backtest is executed.
          </div>

          <form onSubmit={handlePreview} className="rounded-xl border border-white/[0.07] bg-[#101827] p-5">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">Backtest Configuration</h2>
                <p className="mt-1 text-sm text-gray-400">
                  Select a strategy, instrument, historical date range and risk parameters.
                </p>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#080d18] px-3 py-2 text-xs text-gray-400">
                Decision timeframe: <span className="font-medium text-white">{entryTimeframe}</span>
              </div>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              <Field label="Strategy">
                <select className={inputClass} value={strategy} onChange={(e) => setStrategy(e.target.value)}>
                  {strategies.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </Field>

              <Field label={strategy === "ema_flow" ? "EMA Flow Entry Timeframe" : "Entry Timeframe"}>
                <select className={inputClass} value={entryTimeframe} onChange={(e) => setEntryTimeframe(e.target.value)}>
                  <option value="M5">M5</option>
                  <option value="M15">M15</option>
                </select>
              </Field>

              {strategy === "indicator_ema_crossover" && (
                <Field label="Range Filter Candidate">
                  <select className={inputClass} value={rangeFilter} onChange={(e) => setRangeFilter(e.target.value)}>
                    <option value="BASELINE">Baseline (No Filter)</option>
                    <option value="A">Candidate A</option>
                    <option value="B">Candidate B</option>
                    <option value="C">Candidate C</option>
                  </select>
                </Field>
              )}

              <Field label="Instrument">
                <select className={inputClass} value={symbol} onChange={(e) => setSymbol(e.target.value)}>
                  {symbols.map((item) => <option key={item}>{item}</option>)}
                </select>
              </Field>

              <Field label="Start date">
                <input className={inputClass} type="date" value={startDate} max={endDate} onChange={(e) => setStartDate(e.target.value)} required />
              </Field>

              <Field label="End date">
                <input className={inputClass} type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} required />
              </Field>

              <Field label="Starting balance ($)">
                <input className={inputClass} type="number" min="1" step="0.01" value={initialBalance} onChange={(e) => setInitialBalance(e.target.value)} required />
              </Field>

              <Field label="Position Sizing Mode">
                <select className={inputClass} value={sizingMode} onChange={(e) => setSizingMode(e.target.value)}>
                  <option value="RISK_BASED">Risk-Based Sizing (%)</option>
                  <option value="FIXED_LOT">Fixed Lot Size</option>
                </select>
              </Field>

              {sizingMode === "FIXED_LOT" && (
                <Field label="Fixed Lot Size (lots)">
                  <input className={inputClass} type="number" min="0.01" step="0.01" value={fixedLot} onChange={(e) => setFixedLot(e.target.value)} />
                </Field>
              )}

              <Field label="Risk per trade (%)">
                <input className={inputClass} type="number" min="0.01" max="1" step="0.01" value={riskPerTrade} onChange={(e) => setRiskPerTrade(e.target.value)} />
              </Field>

              <Field label="Risk/reward ratio">
                <input className={inputClass} type="number" min="0.1" step="0.1" value={riskReward} onChange={(e) => setRiskReward(e.target.value)} />
              </Field>

              <Field label="Max daily loss (%)">
                <input className={inputClass} type="number" min="0.01" max="3" step="0.01" value={maxDailyLoss} onChange={(e) => setMaxDailyLoss(e.target.value)} />
              </Field>

              <Field label="Max open trades">
                <input className={inputClass} type="number" min="1" step="1" value={maxOpenTrades} onChange={(e) => setMaxOpenTrades(e.target.value)} />
              </Field>

              <Field label="Max trades per day">
                <input className={inputClass} type="number" min="1" step="1" value={maxTradesPerDay} onChange={(e) => setMaxTradesPerDay(e.target.value)} />
              </Field>

              <Field label="Commission per lot ($)">
                <input className={inputClass} type="number" min="0" step="0.01" value={commission} onChange={(e) => setCommission(e.target.value)} />
              </Field>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.07] pt-5">
              <p className="max-w-2xl text-xs leading-5 text-gray-500">
                Preview settings only. Historical Bid/Spread data, execution costs and strategy rules
                are not processed in this frontend-only phase.
              </p>
              <button type="submit" className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-blue-500">
                Preview Sample Results
              </button>
            </div>
          </form>

          <section>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Performance Overview</h2>
              <span className="text-xs text-gray-500">
                {hasResults ? `${strategyName} · ${symbol} · ${startDate} to ${endDate}` : "No preview generated"}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              <Metric label="Net Profit (Closed)" value={hasResults ? "$40.00" : "—"} note={hasResults ? "0.40% sample return" : "Awaiting preview"} color="text-emerald-400" />
              <Metric label="Win Rate" value={hasResults ? "60.0%" : "—"} note={hasResults ? "3W / 2L / 0BE" : "Awaiting preview"} />
              <Metric label="Profit Factor" value={hasResults ? "4.00" : "—"} note={hasResults ? "Gross $60.00 / $15.00" : "Awaiting preview"} />
              <Metric label="Max Drawdown" value={hasResults ? "$10.00" : "—"} note={hasResults ? "0.10% of peak equity" : "Awaiting preview"} color="text-amber-400" />
              <Metric label="Closed Trades" value={hasResults ? "5" : "—"} note="Sample records" />
              <Metric label="Ending Balance" value={hasResults ? money(Number(initialBalance) + 40) : "—"} note={`Started at ${money(Number(initialBalance) || 0)}`} />
              <Metric label="Current Equity" value={hasResults ? money(Number(initialBalance) + 40) : "—"} note="Sample equity" />
              <Metric label="Unrealized P&L" value={hasResults ? "$0.00" : "—"} note="No open sample positions" />
            </div>
          </section>

          <section className="space-y-4 rounded-xl border border-white/[0.07] bg-[#101827] p-5">
            <div>
              <h2 className="font-semibold text-white">Market Replay Candlestick Chart</h2>
              <p className="mt-1 text-sm text-gray-400">
                Illustrative M1 candles with sample price movement. This chart is not loaded from historical market data.
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-[#080d18] p-3">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-white">{symbol} · M1</span>
                <span className="rounded bg-blue-500/15 px-2 py-1 text-blue-300">Sample replay</span>
              </div>
              <ReplayChart />
              <div className="mt-2 flex flex-wrap gap-4 text-xs text-gray-400">
                <span><span className="text-emerald-400">■</span> Bullish candle</span>
                <span><span className="text-red-400">■</span> Bearish candle</span>
                <span className="text-blue-300">—</span> Sample reference marker
              </div>
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-white/[0.07] bg-[#101827]">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] p-5">
              <div>
                <h2 className="font-semibold text-white">Simulated Trade Records</h2>
                <p className="mt-1 text-sm text-gray-400">Illustrative records for the frontend preview only.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {([
                  ["closed", `Closed (${hasResults ? 5 : 0})`],
                  ["open", "Open (0)"],
                  ["pending", "Pending (0)"],
                  ["rejected", "Rejected (0)"],
                ] as [TradeTab, string][]).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveTab(key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      activeTab === key ? "bg-blue-600 text-white" : "bg-white/[0.04] text-gray-400 hover:text-white"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {activeTrades.length === 0 ? (
              <div className="flex min-h-[150px] flex-col items-center justify-center px-5 text-center">
                <p className="text-sm font-medium text-gray-300">No {activeTab} records</p>
                <p className="mt-1 text-xs text-gray-500">
                  {hasResults ? `There are no sample ${activeTab} records.` : "Generate the sample preview to inspect the example trade records."}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-left text-xs">
                  <thead className="border-b border-white/[0.07] bg-[#080d18]/60 text-gray-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">ID</th>
                      <th className="px-4 py-3 font-medium">Dir</th>
                      <th className="px-4 py-3 font-medium">Vol</th>
                      <th className="px-4 py-3 font-medium">Entry</th>
                      <th className="px-4 py-3 font-medium">SL / TP</th>
                      <th className="px-4 py-3 font-medium">Exit</th>
                      <th className="px-4 py-3 font-medium">P&amp;L / Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {activeTrades.map((trade) => (
                      <tr
                        key={trade.id}
                        onClick={() => setSelectedTrade(trade)}
                        className={`cursor-pointer transition ${selectedTrade?.id === trade.id ? "bg-blue-500/15" : "hover:bg-white/[0.04]"}`}
                      >
                        <td className="px-4 py-3 font-mono text-gray-300">{trade.id}</td>
                        <td className="px-4 py-3">
                          <span className={`rounded px-2 py-0.5 font-medium ${trade.direction === "BUY" ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"}`}>{trade.direction}</span>
                        </td>
                        <td className="px-4 py-3 font-mono text-gray-300">{trade.volume.toFixed(2)} lot</td>
                        <td className="px-4 py-3 font-mono text-gray-200">{trade.entry.toFixed(3)}<div className="text-[11px] text-gray-500">{trade.date}</div></td>
                        <td className="px-4 py-3 text-gray-300"><div>SL: {trade.sl.toFixed(3)}</div><div className="text-[11px] text-gray-500">TP: {trade.tp.toFixed(3)}</div></td>
                        <td className="px-4 py-3 font-mono text-gray-200">{trade.exit.toFixed(3)}<div className="text-[11px] text-gray-500">{trade.status}</div></td>
                        <td className={`px-4 py-3 font-medium ${trade.pnl >= 0 ? "text-emerald-400" : "text-red-400"}`}>{money(trade.pnl)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {selectedTrade && (
              <div className="border-t border-white/[0.07] bg-[#080d18] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-white">Selected Trade — {selectedTrade.id}</h3>
                  <button type="button" onClick={() => setSelectedTrade(null)} className="text-xs text-gray-400 hover:text-white">Clear Selection</button>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
                  <div><p className="text-xs text-gray-500">Direction</p><p className="mt-1 text-sm text-white">{selectedTrade.direction}</p></div>
                  <div><p className="text-xs text-gray-500">Entry Price</p><p className="mt-1 font-mono text-sm text-white">{selectedTrade.entry.toFixed(3)}</p></div>
                  <div><p className="text-xs text-gray-500">Exit Price</p><p className="mt-1 font-mono text-sm text-white">{selectedTrade.exit.toFixed(3)}</p></div>
                  <div><p className="text-xs text-gray-500">Stop Loss</p><p className="mt-1 font-mono text-sm text-red-300">{selectedTrade.sl.toFixed(3)}</p></div>
                  <div><p className="text-xs text-gray-500">Take Profit</p><p className="mt-1 font-mono text-sm text-emerald-300">{selectedTrade.tp.toFixed(3)}</p></div>
                  <div><p className="text-xs text-gray-500">Realized P&amp;L</p><p className={`mt-1 font-mono text-sm ${selectedTrade.pnl >= 0 ? "text-emerald-400" : "text-red-400"}`}>{money(selectedTrade.pnl)}</p></div>
                </div>
              </div>
            )}
          </section>

          <p className="text-right text-[11px] text-gray-500">
            Frontend preview · Sample values are not actual backtest results.
          </p>
        </div>
      </main>
    </div>
  );
}
PAGE

echo ""
echo "Phase 4 Backtesting page created successfully."
echo "Created: app/backtesting/page.tsx"
echo "No existing files or package dependencies were changed."
