"use client";

import { useState } from "react";
import Link from "next/link";
import Sidebar from "../components/Sidebar";

type Position = {
  id: string;
  symbol: string;
  direction: "BUY" | "SELL";
  volume: number;
  entryPrice: number;
  currentPrice: number;
  profit: number;
};

const initialPositions: Position[] = [
  {
    id: "SIM-10241",
    symbol: "Volatility 25 Index",
    direction: "BUY",
    volume: 0.5,
    entryPrice: 3088.452,
    currentPrice: 3092.452,
    profit: 18.5,
  },
  {
    id: "SIM-10242",
    symbol: "Volatility 25 Index",
    direction: "SELL",
    volume: 0.5,
    entryPrice: 3095.405,
    currentPrice: 3093.405,
    profit: 7,
  },
];

const account = {
  balance: 9998.86,
  equity: 10024.36,
  freeMargin: 9898.86,
  usedMargin: 125.5,
  dailyPnl: 24.36,
};

const symbols = [
  "Volatility 10 Index",
  "Volatility 25 Index",
  "Volatility 50 Index",
  "Volatility 75 Index",
  "Volatility 100 Index",
];

function formatMoney(value: number) {
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function TradePage() {
  const [mode, setMode] = useState<"manual" | "automated">("manual");
  const [symbol, setSymbol] = useState("Volatility 25 Index");
  const [volume, setVolume] = useState("0.5");
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [previewMessage, setPreviewMessage] = useState("");
  const [automatedPreviewRunning, setAutomatedPreviewRunning] =
    useState(false);

  const [positions] = useState(initialPositions);

  function previewOrder(direction: "BUY" | "SELL") {
    const parsedVolume = Number(volume);

    if (!Number.isFinite(parsedVolume) || parsedVolume <= 0) {
      setPreviewMessage("Enter a valid volume greater than zero.");
      return;
    }

    setPreviewMessage(
      `${direction} preview prepared for ${symbol} at ${parsedVolume} lots. No real order was sent.`
    );
  }

  return (
    <div className="min-h-screen bg-[#080d18] text-white">
      <Sidebar />

      <main className="min-h-screen px-6 py-8 md:ml-[250px] md:px-8">
        <div className="mx-auto max-w-7xl space-y-8">
          <header>
            <p className="text-sm text-slate-400">Trading workspace</p>
            <h1 className="mt-1 text-3xl font-semibold">Trade</h1>
            <p className="mt-2 text-sm text-slate-400">
              Manage manual trade previews and automated trading controls.
            </p>
          </header>

          {/* Account Overview */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {[
              ["Balance", formatMoney(account.balance)],
              ["Equity", formatMoney(account.equity)],
              ["Free Margin", formatMoney(account.freeMargin)],
              ["Used Margin", formatMoney(account.usedMargin)],
              ["Today's P/L", formatMoney(account.dailyPnl)],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-xl border border-slate-800 bg-[#111827] p-5"
              >
                <p className="text-sm text-slate-400">{label}</p>
                <p className="mt-3 text-xl font-semibold">{value}</p>
              </div>
            ))}
          </section>

          {/* Trading Mode */}
          <section className="rounded-xl border border-slate-800 bg-[#111827] p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold">Trading Mode</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Choose how you want to manage trading.
                </p>
              </div>

              <div className="flex rounded-lg bg-[#080d18] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode("manual");
                    setPreviewMessage("");
                  }}
                  className={`rounded-md px-5 py-2 text-sm ${
                    mode === "manual"
                      ? "bg-blue-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Manual Trading
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMode("automated");
                    setPreviewMessage("");
                  }}
                  className={`rounded-md px-5 py-2 text-sm ${
                    mode === "automated"
                      ? "bg-blue-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Automated Trading
                </button>
              </div>
            </div>
          </section>

          {/* Manual Trading */}
          {mode === "manual" ? (
            <section className="rounded-xl border border-slate-800 bg-[#111827] p-6">
              <div className="mb-6">
                <h2 className="text-xl font-semibold">Manual Trading</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Select a market and prepare a BUY or SELL trade.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <label className="space-y-2">
                  <span className="text-sm text-slate-300">
                    Trading Symbol
                  </span>
                  <select
                    value={symbol}
                    onChange={(event) => setSymbol(event.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080d18] px-4 py-3 text-white outline-none focus:border-blue-500"
                  >
                    {symbols.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-2">
                  <span className="text-sm text-slate-300">
                    Volume (Lots)
                  </span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={volume}
                    onChange={(event) => setVolume(event.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080d18] px-4 py-3 text-white outline-none focus:border-blue-500"
                  />
                </label>

                <label className="space-y-2">
                  <span className="text-sm text-slate-300">
                    Stop Loss (Optional)
                  </span>
                  <input
                    type="number"
                    value={stopLoss}
                    onChange={(event) => setStopLoss(event.target.value)}
                    placeholder="Enter stop-loss price"
                    className="w-full rounded-lg border border-slate-700 bg-[#080d18] px-4 py-3 text-white outline-none focus:border-blue-500"
                  />
                </label>

                <label className="space-y-2">
                  <span className="text-sm text-slate-300">
                    Take Profit (Optional)
                  </span>
                  <input
                    type="number"
                    value={takeProfit}
                    onChange={(event) => setTakeProfit(event.target.value)}
                    placeholder="Enter take-profit price"
                    className="w-full rounded-lg border border-slate-700 bg-[#080d18] px-4 py-3 text-white outline-none focus:border-blue-500"
                  />
                </label>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => previewOrder("BUY")}
                  className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white transition hover:bg-emerald-500"
                >
                  BUY
                </button>

                <button
                  type="button"
                  onClick={() => previewOrder("SELL")}
                  className="rounded-lg bg-red-600 px-5 py-3 font-semibold text-white transition hover:bg-red-500"
                >
                  SELL
                </button>
              </div>

              {previewMessage && (
                <p className="mt-4 rounded-lg border border-slate-700 bg-[#080d18] p-3 text-sm text-slate-300">
                  {previewMessage}
                </p>
              )}

              <p className="mt-4 text-xs text-amber-400">
                Preview only. These controls are not connected to MetaTrader
                and will not execute real orders.
              </p>
            </section>
          ) : (
            /* Automated Trading */
            <section className="rounded-xl border border-slate-800 bg-[#111827] p-6">
              <h2 className="text-xl font-semibold">Automated Trading</h2>
              <p className="mt-2 text-sm text-slate-400">
                Configure and activate your trading strategy from the
                Strategies page.
              </p>

              <div className="mt-5 rounded-lg border border-slate-700 bg-[#080d18] p-5">
                <p className="text-sm text-slate-400">Strategy selection</p>
                <p className="mt-2 font-medium">
                  Strategy configuration is managed separately.
                </p>
                <Link
                  href="/strategies"
                  className="mt-4 inline-block text-sm text-blue-400 hover:text-blue-300"
                >
                  Go to Strategies →
                </Link>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-medium">
                    {automatedPreviewRunning
                      ? "Automation preview running"
                      : "Automation preview stopped"}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    This is a local interface preview, not an active trading
                    engine.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setAutomatedPreviewRunning((current) => !current)
                  }
                  className={`rounded-lg px-5 py-3 text-sm font-semibold ${
                    automatedPreviewRunning
                      ? "bg-red-600 hover:bg-red-500"
                      : "bg-blue-600 hover:bg-blue-500"
                  }`}
                >
                  {automatedPreviewRunning ? "Stop Trading" : "Start Trading"}
                </button>
              </div>
            </section>
          )}

          {/* Recent Open Positions - always visible */}
          <section className="rounded-xl border border-slate-800 bg-[#111827] p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold">
                  Recent Open Positions
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  Current example positions for the account overview.
                </p>
              </div>

              <span className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300">
                {positions.length} positions
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[750px] text-left text-sm">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="px-3 py-3 font-medium">Position</th>
                    <th className="px-3 py-3 font-medium">Symbol</th>
                    <th className="px-3 py-3 font-medium">Direction</th>
                    <th className="px-3 py-3 font-medium">Volume</th>
                    <th className="px-3 py-3 font-medium">Entry Price</th>
                    <th className="px-3 py-3 font-medium">Current Price</th>
                    <th className="px-3 py-3 font-medium">Floating P/L</th>
                  </tr>
                </thead>

                <tbody>
                  {positions.map((position) => (
                    <tr
                      key={position.id}
                      className="border-b border-slate-800 last:border-0"
                    >
                      <td className="px-3 py-4 text-slate-300">
                        {position.id}
                      </td>
                      <td className="px-3 py-4">{position.symbol}</td>
                      <td
                        className={`px-3 py-4 font-medium ${
                          position.direction === "BUY"
                            ? "text-emerald-400"
                            : "text-red-400"
                        }`}
                      >
                        {position.direction}
                      </td>
                      <td className="px-3 py-4">{position.volume}</td>
                      <td className="px-3 py-4">
                        {position.entryPrice.toFixed(3)}
                      </td>
                      <td className="px-3 py-4">
                        {position.currentPrice.toFixed(3)}
                      </td>
                      <td
                        className={`px-3 py-4 font-medium ${
                          position.profit >= 0
                            ? "text-emerald-400"
                            : "text-red-400"
                        }`}
                      >
                        {formatMoney(position.profit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="mt-4 text-xs text-amber-400">
              Example data only. Account figures and positions are not yet
              retrieved from MetaTrader.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
