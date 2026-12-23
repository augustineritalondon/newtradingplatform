"use client";

import Sidebar from "../components/Sidebar";

import { useEffect, useState, type ReactNode } from "react";

const API_BASE = "http://127.0.0.1:8000";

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
    id: "scalping",
    name: "EMA Scalp V1",
    category: "Short-Term Trading",
    status: "Available",
    description:
      "Uses the H4 EMA 9/21 relationship to establish trend direction and confirmed M15 EMA 9/21 crossovers for entries and exits.",
    timeframes: ["H4", "M15"],
    indicators: ["EMA 9", "EMA 21"],
    entryConditions: [
      "H4 EMA 9/21 establishes the trend direction.",
      "Wait for a confirmed M15 EMA 9/21 crossover in the H4 trend direction.",
      "Open the configured number of positions using the selected lot size.",
    ],
    exitConditions: [
      "Close each position independently at its configured monetary profit target.",
      "Close remaining positions when M15 produces an opposite confirmed crossover.",
      "No fixed monetary stop loss; losing positions remain open until the opposite crossover.",
    ],
  },
];function Panel({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="mt-8 border-t border-white/[0.09] pt-7">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </div>
  );
}

export default function StrategiesPage() {
  const [selectedId, setSelectedId] = useState("scalping");
  const [activatedId, setActivatedId] = useState<string | null>(null);

  const [smcTimeframe, setSmcTimeframe] = useState<"M15" | "M5">("M5");
  const [savedSmcTimeframe, setSavedSmcTimeframe] =
    useState<"M15" | "M5">("M5");

  const [emaTimeframe, setEmaTimeframe] = useState<"M5" | "M15">("M5");
  const [savedEmaTimeframe, setSavedEmaTimeframe] =
    useState<"M5" | "M15">("M5");

  const [configMessage, setConfigMessage] = useState("");
  const [configBusy, setConfigBusy] = useState(false);
  const [profitTargetUsd, setProfitTargetUsd] = useState("5");
  const [positionsPerSignal, setPositionsPerSignal] = useState("1");
  const [lotSizeMode, setLotSizeMode] = useState<"minimum" | "custom">("minimum");
  const [customLotSize, setCustomLotSize] = useState("0.01");

  useEffect(() => {
    let cancelled = false;

    async function loadStrategyConfig() {
      try {
        const response = await fetch(`${API_BASE}/api/strategies/active`, {
          cache: "no-store",
        });
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data?.detail || "Could not load shared strategy settings.");
        }

        if (cancelled) return;

        const settings = data.settings ?? {};
        setProfitTargetUsd(String(settings.profitTargetUsd ?? 5));
        setPositionsPerSignal(String(settings.positionsPerSignal ?? 1));
        setLotSizeMode(settings.lotSizeMode === "custom" ? "custom" : "minimum");
        setCustomLotSize(String(settings.customLotSize ?? "0.01"));
        setActivatedId(data.active === true ? "scalping" : null);
        setConfigMessage("Loaded shared EMA Scalp V1 settings.");
      } catch (error) {
        if (!cancelled) {
          setConfigMessage(
            error instanceof Error ? error.message : "Could not load shared strategy settings."
          );
        }
      }
    }

    void loadStrategyConfig();
    return () => {
      cancelled = true;
    };
  }, []);

  async function saveEmaScalpSettings() {
    const target = Number(profitTargetUsd);
    const positions = Number(positionsPerSignal);
    const lot = Number(customLotSize);

    if (!Number.isFinite(target) || target <= 0) {
      setConfigMessage("Profit target must be greater than zero.");
      return;
    }
    if (!Number.isInteger(positions) || positions < 1 || positions > 20) {
      setConfigMessage("Maximum positions per entry signal must be between 1 and 20.");
      return;
    }
    if (lotSizeMode === "custom" && (!Number.isFinite(lot) || lot <= 0)) {
      setConfigMessage("Custom lot size must be greater than zero.");
      return;
    }

    setConfigBusy(true);
    try {
      const response = await fetch(`${API_BASE}/api/strategies/active`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          active: activatedId === "scalping",
          settings: {
            profitTargetUsd: target,
            positionsPerSignal: positions,
            lotSizeMode,
            customLotSize: lotSizeMode === "custom" ? lot : null,
          },
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.detail || "Could not save shared strategy settings.");
      }

      setActivatedId(data.active === true ? "scalping" : null);
      setConfigMessage("EMA Scalp V1 settings saved to the shared platform configuration.");
    } catch (error) {
      setConfigMessage(
        error instanceof Error ? error.message : "Could not save shared strategy settings."
      );
    } finally {
      setConfigBusy(false);
    }
  }

  const selectedStrategy =
    strategies.find((strategy) => strategy.id === selectedId) ?? strategies[0];

  const isAvailable = selectedStrategy.status === "Available";
  const isActivated = activatedId === selectedStrategy.id;

  async function toggleEmaScalpActivation() {
    if (!isAvailable || configBusy) return;

    setConfigBusy(true);
    try {
      const response = await fetch(`${API_BASE}/api/strategies/active`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          active: !isActivated,
          settings: {
            profitTargetUsd: Number(profitTargetUsd),
            positionsPerSignal: Number(positionsPerSignal),
            lotSizeMode,
            customLotSize: lotSizeMode === "custom" ? Number(customLotSize) : null,
          },
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.detail || "Could not update strategy activation.");
      }

      setActivatedId(data.active === true ? "scalping" : null);
      setConfigMessage(
        data.active
          ? "EMA Scalp V1 is active in the shared platform configuration."
          : "EMA Scalp V1 has been deactivated in the shared platform configuration."
      );
    } catch (error) {
      setConfigMessage(
        error instanceof Error ? error.message : "Could not update strategy activation."
      );
    } finally {
      setConfigBusy(false);
    }
  }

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
      <header className="border-b border-white/[0.08] bg-gradient-to-r from-[#101a2b] via-[#0c1524] to-[#080d18] px-6 py-7 lg:px-10">
        <p className="text-sm text-gray-500">Trading configuration</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-white">Strategies</h1>
        <p className="mt-2 text-sm text-gray-400">
          Explore, configure and manage your automated trading strategies.
        </p>
      </header>

      <div className="grid lg:h-[calc(100vh-110px)] lg:grid-cols-[minmax(260px,0.85fr)_minmax(0,1.65fr)] lg:overflow-hidden">
        {/* STRATEGY LIBRARY */}
        <aside className="min-h-0 border-b border-white/[0.08] bg-[#0c1524] p-5 lg:h-full lg:overflow-y-auto lg:border-b-0 lg:border-r lg:p-6">
          <div className="mb-5">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Strategy library</h2>
              <span className="text-xs text-gray-500">
                {strategies.length} {strategies.length === 1 ? "strategy" : "strategies"}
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
                  className={`w-full rounded-xl border p-5 text-left shadow-sm transition duration-200 ${
                    selected
                      ? "border-blue-400/40 bg-gradient-to-br from-[#172b46] to-[#111d30] shadow-lg shadow-blue-950/20"
                      : "border-white/[0.08] bg-[#111c2d] hover:border-white/[0.18] hover:bg-[#142137]"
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

          <div className="mt-6 rounded-xl border border-dashed border-white/[0.14] bg-white/[0.015] p-4">
            <p className="text-sm font-medium text-gray-300">More strategies</p>
            <p className="mt-1 text-xs leading-5 text-gray-500">
              Additional strategies can be added to this library as the trading
              engine expands.
            </p>
          </div>
        </aside>

        {/* STRATEGY DETAILS */}
        <section className="min-h-0 min-w-0 bg-[#080d18] p-5 lg:h-full lg:overflow-y-auto lg:p-8">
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

            <div className="rounded-2xl border border-white/[0.09] bg-gradient-to-br from-[#142034] to-[#0e1726] p-6 shadow-xl shadow-black/10">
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

              {selectedStrategy.id === "scalping" && (
                <Panel title="EMA Scalp V1 Settings">
                  <p className="mt-1 text-xs leading-5 text-gray-400">
                    These settings apply to each qualifying M15 entry signal.
                    Each position has its own independent profit target.
                  </p>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-gray-400">
                        Profit target per position (USD)
                      </span>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={profitTargetUsd}
                        onChange={(event) => setProfitTargetUsd(event.target.value)}
                        className="w-full rounded-lg border border-white/10 bg-[#080d18] px-3 py-3 text-sm text-white outline-none focus:border-blue-500"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-gray-400">
                        Maximum positions per entry signal
                      </span>
                      <input
                        type="number"
                        min="1"
                        max="20"
                        step="1"
                        value={positionsPerSignal}
                        onChange={(event) => setPositionsPerSignal(event.target.value)}
                        className="w-full rounded-lg border border-white/10 bg-[#080d18] px-3 py-3 text-sm text-white outline-none focus:border-blue-500"
                      />
                    </label>

                    <label className="block sm:col-span-2">
                      <span className="mb-2 block text-xs font-medium text-gray-400">
                        Lot size
                      </span>
                      <select
                        value={lotSizeMode}
                        onChange={(event) => setLotSizeMode(event.target.value as "minimum" | "custom")}
                        className="w-full rounded-lg border border-white/10 bg-[#080d18] px-3 py-3 text-sm text-white outline-none focus:border-blue-500"
                      >
                        <option value="minimum">Use instrument minimum lot size</option>
                        <option value="custom">Enter a custom lot size</option>
                      </select>
                    </label>

                    {lotSizeMode === "custom" && (
                      <label className="block sm:col-span-2">
                        <span className="mb-2 block text-xs font-medium text-gray-400">
                          Custom lot size
                        </span>
                        <input
                          type="number"
                          min="0.001"
                          step="0.001"
                          value={customLotSize}
                          onChange={(event) => setCustomLotSize(event.target.value)}
                          className="w-full rounded-lg border border-white/10 bg-[#080d18] px-3 py-3 text-sm text-white outline-none focus:border-blue-500"
                        />
                      </label>
                    )}
                  </div>

                  <div className="mt-4 rounded-lg border border-white/[0.07] bg-[#0b1220] p-3 text-xs leading-5 text-gray-400">
                    No fixed emergency stop loss. A losing position remains open
                    until an opposite confirmed M15 EMA crossover occurs.
                    The $5 target is applied separately to every position.
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-gray-500">
                      Settings are saved to the shared platform configuration.
                    </span>
                    <button
                      type="button"
                      onClick={saveEmaScalpSettings}
                      className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-500"
                    >
                      Save Strategy Settings
                    </button>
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
                        ? "Activation is saved centrally and shared with Automated Trading. It does not start live orders."
                        : "This strategy must be implemented before it can be activated."}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void toggleEmaScalpActivation()}
                    disabled={!isAvailable || configBusy}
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
              Shared configuration · Live trading remains disabled until backtesting and explicit authorization.
            </p>
          </div>
        </section>
      </div>
      </main>
    </>
  );
}
