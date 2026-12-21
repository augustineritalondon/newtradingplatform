"use client";

import Sidebar from "../components/Sidebar";

import { useState, type ReactNode } from "react";

type Strategy = {
  id: string;
  name: string;
  category: string;
  status: "Available" | "Coming Soon";
  description: string;
  timeframes: string[];
  indicators: string[];
  entryConditions: string[];
  exitConditions: string[];
};

const strategies: Strategy[] = [
  {
    id: "smc",
    name: "Multi-Timeframe SMC",
    category: "Smart Money Concepts",
    status: "Available",
    description:
      "Uses H4 for directional bias and configurable M15 or M5 entry modes with market structure, liquidity, order blocks and fair value gaps.",
    timeframes: ["H4", "M15", "M5"],
    indicators: [
      "EMA 20", "EMA 50", "RSI", "MACD", "ATR", "Stochastic", "ADX",
      "BOS", "CHoCH", "Order Blocks", "Fair Value Gaps",
      "Liquidity Sweeps", "Premium / Discount", "Inducement",
    ],
    entryConditions: [
      "H4 establishes the directional market bias: BULLISH, BEARISH, or NEUTRAL.",
      "M15 identifies a valid SMC setup aligned with H4 bias using structure, liquidity, and zones.",
      "In M15 Entry mode, M15 generates the entry signal directly upon candle close.",
      "In M5 Entry mode, M5 confirms the setup with structure, indicators, and zone interaction.",
      "Risk management checks must approve the trade.",
    ],
    exitConditions: [
      "Stop loss protects the position.",
      "Take profit is determined by trade management rules.",
      "Position management monitors the open trade.",
    ],
  },
  {
    id: "ema_flow",
    name: "EMA Flow",
    category: "H4 Directional Flow",
    status: "Available",
    description:
      "Uses H4 EMA20 and EMA50 alignment, slope and ATR-normalized separation to classify market direction. M5 or M15 provides entry timeframe indicator context.",
    timeframes: ["H4", "M5", "M15"],
    indicators: [
      "H4 EMA 20", "H4 EMA 50", "H4 ATR 14",
      "Entry EMA 9", "Entry EMA 20", "Entry EMA 50",
    ],
    entryConditions: [
      "H4 determines BULLISH_FLOW, BEARISH_FLOW or NO_FLOW.",
      "Bullish flow permits BUY direction only; bearish flow permits SELL direction only.",
      "NO_FLOW means no new entries are permitted.",
      "The selected M5 or M15 timeframe provides EMA9, EMA20 and EMA50 context. Exact entry rules have not yet been defined.",
    ],
    exitConditions: [
      "Entry and exit rules have not yet been defined.",
      "An H4 flow change does not automatically close an existing position.",
    ],
  },
  {
    id: "trend",
    name: "Trend Following",
    category: "Trend Analysis",
    status: "Coming Soon",
    description:
      "Identifies sustained bullish or bearish market trends using moving averages, momentum and trend-strength confirmation.",
    timeframes: ["H1", "M15", "M5"],
    indicators: ["EMA", "RSI", "ADX", "MACD"],
    entryConditions: [
      "Identify a clear market trend.",
      "Confirm trend strength.",
      "Wait for a suitable entry opportunity.",
    ],
    exitConditions: [
      "Exit when trend conditions become invalid.",
      "Apply configured stop loss and take profit.",
    ],
  },
  {
    id: "breakout",
    name: "Breakout Strategy",
    category: "Price Action",
    status: "Coming Soon",
    description:
      "Looks for confirmed breaks of important price levels with volatility and momentum confirmation.",
    timeframes: ["H1", "M15", "M5"],
    indicators: ["ATR", "Bollinger Bands", "Price Structure"],
    entryConditions: [
      "Identify an important support or resistance level.",
      "Wait for a confirmed breakout.",
      "Check momentum and volatility.",
    ],
    exitConditions: [
      "Use stop loss to protect against failed breakouts.",
      "Exit at configured profit targets or invalidation.",
    ],
  },
  {
    id: "scalping",
    name: "Scalping Strategy",
    category: "Short-Term Trading",
    status: "Coming Soon",
    description:
      "Targets shorter-term market opportunities using momentum, price action and precise entry confirmation.",
    timeframes: ["M15", "M5", "M1"],
    indicators: ["EMA", "RSI", "Stochastic", "Price Action"],
    entryConditions: [
      "Identify short-term momentum.",
      "Confirm entry direction.",
      "Check execution and risk conditions.",
    ],
    exitConditions: [
      "Use predefined stop loss.",
      "Close positions according to configured targets or exit signals.",
    ],
  },
];

function Panel({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="mt-8 border-t border-white/[0.07] pt-7">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </div>
  );
}

export default function StrategiesPage() {
  const [selectedId, setSelectedId] = useState("smc");
  const [activatedId, setActivatedId] = useState<string | null>(null);

  const [smcTimeframe, setSmcTimeframe] = useState<"M15" | "M5">("M5");
  const [savedSmcTimeframe, setSavedSmcTimeframe] =
    useState<"M15" | "M5">("M5");

  const [emaTimeframe, setEmaTimeframe] = useState<"M5" | "M15">("M5");
  const [savedEmaTimeframe, setSavedEmaTimeframe] =
    useState<"M5" | "M15">("M5");

  const [configMessage, setConfigMessage] = useState("");

  const selectedStrategy =
    strategies.find((strategy) => strategy.id === selectedId) ?? strategies[0];

  const isAvailable = selectedStrategy.status === "Available";
  const isActivated = activatedId === selectedStrategy.id;

  function saveSmcTimeframe() {
    setSavedSmcTimeframe(smcTimeframe);
    setConfigMessage(`Saved SMC entry timeframe: ${smcTimeframe}.`);
  }

  function saveEmaTimeframe() {
    setSavedEmaTimeframe(emaTimeframe);
    setConfigMessage(`Saved EMA Flow entry timeframe: ${emaTimeframe}.`);
  }

  return (
    <>
      <Sidebar />
      <main className="min-h-screen bg-[#080d18] text-white lg:ml-[250px]">
      <header className="border-b border-white/[0.06] px-6 py-6 lg:px-10">
        <p className="text-sm text-gray-500">Trading configuration</p>
        <h1 className="mt-1 text-2xl font-semibold">Strategies</h1>
        <p className="mt-2 text-sm text-gray-400">
          Explore, configure and manage your automated trading strategies.
        </p>
      </header>

      <div className="grid lg:h-[calc(100vh-110px)] lg:grid-cols-[minmax(260px,0.85fr)_minmax(0,1.65fr)] lg:overflow-hidden">
        {/* STRATEGY LIBRARY */}
        <aside className="min-h-0 border-b border-white/[0.06] bg-[#0b1220] p-5 lg:h-full lg:overflow-y-auto lg:border-b-0 lg:border-r lg:p-6">
          <div className="mb-5">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Strategy library</h2>
              <span className="text-xs text-gray-500">
                {strategies.length} strategies
              </span>
            </div>
            <p className="mt-1 text-xs text-gray-500">
              Select a strategy to view its details.
            </p>
          </div>

          <div className="space-y-3">
            {strategies.map((strategy) => {
              const selected = selectedId === strategy.id;
              const active = activatedId === strategy.id;
              const available = strategy.status === "Available";

              return (
                <button
                  key={strategy.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(strategy.id);
                    setConfigMessage("");
                  }}
                  className={`w-full rounded-xl border p-4 text-left transition ${
                    selected
                      ? "border-blue-500/50 bg-blue-500/[0.09]"
                      : "border-white/[0.07] bg-[#101827] hover:border-white/[0.15]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold">{strategy.name}</h3>
                      <p className="mt-1 text-xs text-gray-500">
                        {strategy.category}
                      </p>
                    </div>

                    <span
                      className={`shrink-0 rounded-full px-2 py-1 text-[10px] ${
                        active
                          ? "bg-emerald-500/10 text-emerald-400"
                          : available
                            ? "bg-blue-500/10 text-blue-400"
                            : "bg-white/[0.06] text-gray-500"
                      }`}
                    >
                      {active ? "Activated" : available ? "Available" : "Coming soon"}
                    </span>
                  </div>

                  <div className="mt-4 flex items-center justify-between">
                    <div className="flex flex-wrap gap-1.5">
                      {strategy.timeframes.map((timeframe) => (
                        <span
                          key={timeframe}
                          className="rounded bg-white/[0.06] px-2 py-1 text-[10px] text-gray-400"
                        >
                          {timeframe}
                        </span>
                      ))}
                    </div>
                    <span className="text-xs text-blue-400">
                      {selected ? "Viewing" : "Details →"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-6 rounded-xl border border-dashed border-white/[0.12] p-4">
            <p className="text-sm font-medium text-gray-300">More strategies</p>
            <p className="mt-1 text-xs leading-5 text-gray-500">
              Additional strategies can be added to this library as the trading
              engine expands.
            </p>
          </div>
        </aside>

        {/* STRATEGY DETAILS */}
        <section className="min-h-0 min-w-0 p-5 lg:h-full lg:overflow-y-auto lg:p-8">
          <div className="mx-auto max-w-4xl">
            <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-blue-400">
                  Strategy details
                </p>
                <h2 className="mt-2 text-2xl font-semibold">
                  {selectedStrategy.name}
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  {selectedStrategy.category}
                </p>
              </div>

              <span
                className={`rounded-full px-3 py-1.5 text-xs ${
                  isActivated
                    ? "bg-emerald-500/10 text-emerald-400"
                    : isAvailable
                      ? "bg-blue-500/10 text-blue-400"
                      : "bg-white/[0.06] text-gray-400"
                }`}
              >
                {isActivated ? "Activated in preview" : selectedStrategy.status}
              </span>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#101827] p-6">
              <h3 className="text-sm font-semibold">Overview</h3>
              <p className="mt-3 text-sm leading-7 text-gray-400">
                {selectedStrategy.description}
              </p>

              <div className="mt-7 grid gap-7 md:grid-cols-2">
                <div>
                  <h3 className="text-sm font-semibold">Timeframes used</h3>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {selectedStrategy.timeframes.map((timeframe) => (
                      <span
                        key={timeframe}
                        className="rounded-lg border border-blue-500/20 bg-blue-500/[0.07] px-3 py-2 text-sm text-blue-300"
                      >
                        {timeframe}
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold">Indicators and tools</h3>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {selectedStrategy.indicators.map((indicator) => (
                      <span
                        key={indicator}
                        className="rounded-lg border border-white/[0.08] bg-[#0b1220] px-3 py-2 text-xs text-gray-300"
                      >
                        {indicator}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <Panel title="Entry conditions">
                <div className="mt-4 space-y-4">
                  {selectedStrategy.entryConditions.map((condition, index) => (
                    <div key={condition} className="flex gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-500/10 text-xs text-blue-400">
                        {index + 1}
                      </span>
                      <p className="text-sm leading-6 text-gray-400">
                        {condition}
                      </p>
                    </div>
                  ))}
                </div>
              </Panel>

              <Panel title="Exit conditions">
                <div className="mt-4 space-y-3">
                  {selectedStrategy.exitConditions.map((condition) => (
                    <div key={condition} className="flex gap-3">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-gray-500" />
                      <p className="text-sm leading-6 text-gray-400">
                        {condition}
                      </p>
                    </div>
                  ))}
                </div>
              </Panel>

              {/* SMC CONFIGURATION */}
              {selectedStrategy.id === "smc" && (
                <Panel title="Entry Timeframe">
                  <p className="mt-1 text-xs text-gray-400">
                    Choose whether SMC entries are generated directly on M15
                    or confirmed on M5.
                  </p>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {[
                      {
                        value: "M15" as const,
                        title: "M15 Entry",
                        description:
                          "H4 sets directional bias; M15 evaluates the SMC setup and generates the entry signal directly on M15 close.",
                      },
                      {
                        value: "M5" as const,
                        title: "M5 Entry",
                        description:
                          "H4 sets directional bias; M15 identifies the setup and M5 confirms structure, indicators, and zone before entry.",
                      },
                    ].map((mode) => (
                      <button
                        key={mode.value}
                        type="button"
                        onClick={() => {
                          setSmcTimeframe(mode.value);
                          setConfigMessage("");
                        }}
                        className={`rounded-xl border p-4 text-left transition ${
                          smcTimeframe === mode.value
                            ? "border-blue-500/50 bg-blue-500/[0.08]"
                            : "border-white/[0.07] bg-[#0b1220] hover:border-white/20"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-white">
                            {mode.title}
                          </span>
                          <span
                            className={`h-3.5 w-3.5 rounded-full border-2 ${
                              smcTimeframe === mode.value
                                ? "border-blue-400 bg-blue-400"
                                : "border-gray-600"
                            }`}
                          />
                        </div>
                        <p className="mt-2 text-xs leading-5 text-gray-400">
                          {mode.description}
                        </p>
                      </button>
                    ))}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-gray-500">
                      Preview saved setting: {savedSmcTimeframe} Entry
                    </span>
                    <button
                      type="button"
                      disabled={smcTimeframe === savedSmcTimeframe}
                      onClick={saveSmcTimeframe}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-blue-600/40 disabled:text-white/60"
                    >
                      Save Entry Mode
                    </button>
                  </div>
                </Panel>
              )}

              {/* EMA FLOW CONFIGURATION */}
              {selectedStrategy.id === "ema_flow" && (
                <Panel title="EMA Flow Configuration">
                  <div className="rounded-xl border border-white/[0.07] bg-[#0b1220] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold">Market flow preview</h4>
                        <p className="mt-1 text-xs text-gray-500">
                          H4 directional flow · Volatility 25 Index (sample)
                        </p>
                      </div>
                      <span className="rounded-full bg-white/[0.06] px-3 py-1.5 text-xs text-gray-300">
                        Sample data
                      </span>
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-white/[0.07] p-4">
                        <p className="text-xs text-gray-500">H4 market direction</p>
                        <p className="mt-2 text-lg font-semibold text-gray-300">
                          Unavailable
                        </p>
                        <p className="mt-1 text-xs text-gray-500">
                          No live market data connected
                        </p>
                      </div>
                      <div className="rounded-lg border border-white/[0.07] p-4">
                        <p className="text-xs text-gray-500">H4 EMA values</p>
                        <div className="mt-2 space-y-1 text-sm text-gray-300">
                          <p>EMA 20: —</p>
                          <p>EMA 50: —</p>
                          <p>ATR 14: —</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 rounded-xl border border-white/[0.07] bg-[#0b1220] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold">Entry timeframe</h4>
                        <p className="mt-1 text-xs text-gray-500">
                          Select M5 or M15 for EMA indicator context.
                        </p>
                      </div>
                      <span className="text-xs text-gray-400">
                        Saved: {savedEmaTimeframe}
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3">
                      {(["M5", "M15"] as const).map((timeframe) => (
                        <button
                          key={timeframe}
                          type="button"
                          onClick={() => {
                            setEmaTimeframe(timeframe);
                            setConfigMessage("");
                          }}
                          className={`rounded-lg border p-3 text-sm font-medium transition ${
                            emaTimeframe === timeframe
                              ? "border-blue-500/50 bg-blue-500/[0.08] text-blue-300"
                              : "border-white/[0.07] bg-[#101827] text-gray-400 hover:border-white/20"
                          }`}
                        >
                          {timeframe} Entry
                        </button>
                      ))}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs text-gray-500">
                        This setting is independent of SMC.
                      </p>
                      <button
                        type="button"
                        disabled={emaTimeframe === savedEmaTimeframe}
                        onClick={saveEmaTimeframe}
                        className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-blue-600/40 disabled:text-white/60"
                      >
                        Save EMA Flow Settings
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 rounded-xl border border-white/[0.07] bg-[#0b1220] p-4">
                    <h4 className="text-sm font-semibold">
                      {emaTimeframe} indicator context
                    </h4>
                    <div className="mt-3 grid grid-cols-3 gap-3">
                      {["EMA 9", "EMA 20", "EMA 50"].map((label) => (
                        <div key={label}>
                          <p className="text-xs text-gray-500">{label}</p>
                          <p className="mt-1 text-sm font-semibold text-gray-200">—</p>
                        </div>
                      ))}
                    </div>
                    <p className="mt-3 text-xs text-gray-500">
                      Market indicator values are not connected in this preview.
                    </p>
                  </div>
                </Panel>
              )}

              {configMessage && (
                <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
                  {configMessage}
                </div>
              )}

              {/* ACTIVATION */}
              <div className="mt-8 rounded-xl border border-white/[0.08] bg-[#0b1220] p-5">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <h3 className="font-semibold">
                      {isActivated ? "Strategy activated in preview" : "Ready to activate?"}
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-gray-500">
                      {isAvailable
                        ? "Activation here is a dashboard preview only. No trading engine or backend is connected."
                        : "This strategy must be implemented before it can be activated."}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={!isAvailable}
                    onClick={() =>
                      setActivatedId(isActivated ? null : selectedStrategy.id)
                    }
                    className={`rounded-xl px-5 py-3 text-sm font-semibold transition ${
                      isAvailable
                        ? isActivated
                          ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                          : "bg-blue-600 text-white hover:bg-blue-500"
                        : "cursor-not-allowed bg-white/[0.06] text-gray-500"
                    }`}
                  >
                    {isActivated
                      ? "Deactivate Preview"
                      : isAvailable
                        ? "Activate Strategy"
                        : "Coming Soon"}
                  </button>
                </div>
              </div>
            </div>

            <p className="mt-5 text-center text-xs text-gray-600">
              Preview mode · No backend settings or trades are changed.
            </p>
          </div>
        </section>
      </div>
      </main>
    </>
  );
}
