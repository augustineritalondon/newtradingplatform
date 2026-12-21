#!/bin/bash
set -e

echo "Starting Phase 5 — Risk Management"

if [ ! -f "app/components/Sidebar.tsx" ]; then
  echo "ERROR: Sidebar component not found."
  exit 1
fi

if [ -f "app/risk/page.tsx" ]; then
  echo "ERROR: app/risk/page.tsx already exists."
  echo "Stopping to avoid overwriting an existing page."
  exit 1
fi

mkdir -p app/risk

cat > app/risk/page.tsx <<'PAGE'
"use client";

import { useMemo, useState } from "react";
import Sidebar from "../components/Sidebar";

type RiskConfig = {
  riskPerTrade: number;
  riskRewardRatio: number;
  maxDailyLoss: number;
  maxOpenTrades: number;
  maxTradesPerDay: number;
  sizingMode: "RISK_BASED" | "FIXED_LOT";
  fixedLotSize: number;
};

const DEFAULT_CONFIG: RiskConfig = {
  riskPerTrade: 1,
  riskRewardRatio: 2,
  maxDailyLoss: 3,
  maxOpenTrades: 2,
  maxTradesPerDay: 5,
  sizingMode: "RISK_BASED",
  fixedLotSize: 0.5,
};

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
  dayStartEquity: 10000,
  dailyPnl: 24.36,
  openPositions: 1,
  tradesToday: 2,
  currency: "USD",
};

const inputClass =
  "w-full rounded-lg border border-white/10 bg-[#101827] px-3 py-2 text-sm text-white outline-none focus:border-blue-500";

function formatNumber(value: number) {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function Metric({
  label,
  value,
  color = "text-white",
}: {
  label: string;
  value: string;
  color?: string;
}) {
  return (
    <div className="rounded-lg border border-white/[0.07] bg-[#080d18] p-3">
      <div className="text-xs text-gray-400">{label}</div>
      <div className={`mt-1 font-mono text-base font-semibold ${color}`}>
        {value}
      </div>
    </div>
  );
}

function StatusCard({
  title,
  current,
  limit,
  reached,
}: {
  title: string;
  current: string;
  limit: string;
  reached: boolean;
}) {
  return (
    <div className="space-y-2 rounded-lg border border-white/[0.07] bg-[#080d18] p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-gray-200">{title}</span>
        <span
          className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
            reached
              ? "bg-rose-500/15 text-rose-300"
              : "bg-emerald-500/15 text-emerald-300"
          }`}
        >
          {reached ? "LIMIT REACHED" : "OK"}
        </span>
      </div>
      <div className="text-gray-400">
        Current: <span className="font-mono text-white">{current}</span>
        {" / "}Limit: <span className="font-mono text-white">{limit}</span>
      </div>
    </div>
  );
}

export default function RiskManagementPage() {
  const [symbol, setSymbol] = useState("Volatility 25 Index");
  const [config, setConfig] = useState<RiskConfig>({ ...DEFAULT_CONFIG });
  const [savedConfig, setSavedConfig] = useState<RiskConfig>({
    ...DEFAULT_CONFIG,
  });
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(true);

  const dailyLossPct = Math.max(
    0,
    (-ACCOUNT.dailyPnl / ACCOUNT.dayStartEquity) * 100
  );

  const validationErrors = useMemo(() => {
    const errors: string[] = [];

    if (
      !Number.isFinite(config.riskPerTrade) ||
      config.riskPerTrade <= 0 ||
      config.riskPerTrade > 1
    ) {
      errors.push("Risk per trade must be greater than 0% and at most 1.0%.");
    }

    if (
      !Number.isFinite(config.riskRewardRatio) ||
      config.riskRewardRatio <= 0
    ) {
      errors.push("Risk/reward ratio must be greater than 0.");
    }

    if (
      !Number.isFinite(config.maxDailyLoss) ||
      config.maxDailyLoss <= 0 ||
      config.maxDailyLoss > 3
    ) {
      errors.push("Maximum daily loss must be greater than 0% and at most 3.0%.");
    }

    if (
      !Number.isInteger(config.maxOpenTrades) ||
      config.maxOpenTrades < 1
    ) {
      errors.push("Maximum open trades must be an integer of at least 1.");
    }

    if (
      !Number.isInteger(config.maxTradesPerDay) ||
      config.maxTradesPerDay < 1
    ) {
      errors.push("Maximum trades per day must be an integer of at least 1.");
    }

    if (
      config.sizingMode === "FIXED_LOT" &&
      (!Number.isFinite(config.fixedLotSize) || config.fixedLotSize <= 0)
    ) {
      errors.push("Fixed lot size must be a finite positive number.");
    }

    return errors;
  }, [config]);

  const hasUnsavedChanges =
    JSON.stringify(config) !== JSON.stringify(savedConfig);

  function updateConfig<K extends keyof RiskConfig>(
    key: K,
    value: RiskConfig[K]
  ) {
    setConfig((current) => ({ ...current, [key]: value }));
    setSaveMessage("");
  }

  function saveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (validationErrors.length > 0) return;

    const next = { ...config };
    setSavedConfig(next);
    setConfig(next);
    setSavedAt(new Date().toLocaleString());
    setSaveMessage("Risk settings saved locally in this preview.");
  }

  function restoreDefaults() {
    const defaults = { ...DEFAULT_CONFIG };
    setConfig(defaults);
    setSavedConfig(defaults);
    setSavedAt(null);
    setSaveMessage("Default sample risk settings restored.");
  }

  return (
    <div className="flex min-h-screen bg-[#080d18] text-white">
      <Sidebar />

      <main className="min-w-0 flex-1 space-y-6 p-6 lg:ml-[250px] lg:p-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] pb-5">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold">Risk Management</h1>
              <span className="rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-300">
                LOCAL PREVIEW
              </span>
            </div>
            <p className="mt-1 text-sm text-gray-400">
              Configure risk limits and monitor sample account protection levels.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="risk-symbol" className="text-xs text-gray-400">
              Account Context Symbol
            </label>
            <select
              id="risk-symbol"
              value={symbol}
              onChange={(event) => setSymbol(event.target.value)}
              className="rounded-lg border border-white/10 bg-[#101827] px-3 py-1.5 text-xs text-white outline-none focus:border-blue-500"
            >
              {SYMBOLS.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </div>
        </header>

        <div className="rounded-xl border border-blue-500/25 bg-blue-500/[0.07] p-4 text-sm text-blue-200">
          Frontend preview only. Account figures are sample data. Risk settings
          are stored in local page state and do not change backend or trading
          engine configuration.
        </div>

        {/* 1. Account Risk Overview */}
        <section className="space-y-4 rounded-xl border border-white/[0.07] bg-[#101827] p-5 lg:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">
                1. Account Risk Overview
              </h2>
              <p className="text-xs text-gray-400">
                Illustrative account risk context for {symbol}
              </p>
            </div>
            <span className="rounded-full border border-blue-500/30 bg-blue-500/10 px-2.5 py-0.5 text-xs text-blue-300">
              Sample account data
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
            <Metric
              label="Balance"
              value={`${formatNumber(ACCOUNT.balance)} ${ACCOUNT.currency}`}
            />
            <Metric
              label="Equity"
              value={`${formatNumber(ACCOUNT.equity)} ${ACCOUNT.currency}`}
            />
            <Metric
              label="Day-Start Equity"
              value={`${formatNumber(ACCOUNT.dayStartEquity)} ${ACCOUNT.currency}`}
            />
            <Metric
              label="Daily P/L"
              value={`+${formatNumber(ACCOUNT.dailyPnl)} ${ACCOUNT.currency}`}
              color="text-emerald-300"
            />
            <Metric
              label="Daily Loss %"
              value={`${dailyLossPct.toFixed(2)}%`}
            />
            <Metric
              label="Open Positions"
              value={`${ACCOUNT.openPositions} / ${config.maxOpenTrades}`}
            />
            <Metric
              label="Trades Today"
              value={`${ACCOUNT.tradesToday} / ${config.maxTradesPerDay}`}
            />
          </div>
        </section>

        {/* 2. Global Risk Settings */}
        <section className="space-y-5 rounded-xl border border-white/[0.07] bg-[#101827] p-5 lg:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold">
                2. Global Risk Settings
              </h2>
              <p className="mt-0.5 text-xs text-gray-400">
                Last saved:{" "}
                <span className="text-gray-200">
                  {savedAt ?? "Default sample configuration"}
                </span>
              </p>
            </div>

            <button
              type="button"
              onClick={restoreDefaults}
              className="rounded-lg border border-white/10 bg-[#080d18] px-3.5 py-1.5 text-xs font-medium text-gray-200 transition hover:bg-white/5"
            >
              Restore Defaults
            </button>
          </div>

          {saveMessage && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
              {saveMessage}
            </div>
          )}

          <form onSubmit={saveSettings} className="space-y-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-2 rounded-lg border border-white/[0.07] bg-[#080d18] p-4">
                <label className="block text-xs font-medium text-gray-200">
                  Position Sizing Mode
                </label>
                <select
                  value={config.sizingMode}
                  onChange={(event) =>
                    updateConfig(
                      "sizingMode",
                      event.target.value as RiskConfig["sizingMode"]
                    )
                  }
                  className={inputClass}
                >
                  <option value="RISK_BASED">Risk-Based Sizing (%)</option>
                  <option value="FIXED_LOT">Fixed Lot Size</option>
                </select>
                <p className="text-[11px] text-gray-400">
                  Active:{" "}
                  <strong className="text-blue-300">
                    {config.sizingMode === "FIXED_LOT"
                      ? `Fixed Lot (${config.fixedLotSize} lot)`
                      : `Risk-Based (${config.riskPerTrade}%)`}
                  </strong>
                  . Preview setting only.
                </p>
              </div>

              {config.sizingMode === "FIXED_LOT" && (
                <div className="space-y-2 rounded-lg border border-white/[0.07] bg-[#080d18] p-4">
                  <label className="block text-xs font-medium text-gray-200">
                    Fixed Lot Size (lots)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={config.fixedLotSize}
                    onChange={(event) =>
                      updateConfig("fixedLotSize", Number(event.target.value))
                    }
                    className={inputClass}
                  />
                  <p className="text-[11px] text-gray-400">
                    Must align with symbol minimum, maximum and volume step.
                    No automatic adjustment is performed.
                  </p>
                </div>
              )}

              <div className="space-y-2 rounded-lg border border-white/[0.07] bg-[#080d18] p-4">
                <label className="block text-xs font-medium text-gray-200">
                  Risk per Trade (%)
                </label>
                <input
                  type="number"
                  min="0.01"
                  max="1"
                  step="0.05"
                  value={config.riskPerTrade}
                  onChange={(event) =>
                    updateConfig("riskPerTrade", Number(event.target.value))
                  }
                  className={inputClass}
                />
                <p className="text-[11px] text-gray-400">
                  Percentage of account balance risked per trade. Allowed:
                  greater than 0% and at most 1.0%. Sample default: 1%.
                </p>
              </div>

              <div className="space-y-2 rounded-lg border border-white/[0.07] bg-[#080d18] p-4">
                <label className="block text-xs font-medium text-gray-200">
                  Risk / Reward Ratio
                </label>
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={config.riskRewardRatio}
                  onChange={(event) =>
                    updateConfig("riskRewardRatio", Number(event.target.value))
                  }
                  className={inputClass}
                />
                <p className="text-[11px] text-gray-400">
                  Target reward multiple relative to stop-loss distance.
                  Must be greater than zero. Sample default: 2.
                </p>
              </div>

              <div className="space-y-2 rounded-lg border border-white/[0.07] bg-[#080d18] p-4">
                <label className="block text-xs font-medium text-gray-200">
                  Maximum Daily Loss (%)
                </label>
                <input
                  type="number"
                  min="0.01"
                  max="3"
                  step="0.01"
                  value={config.maxDailyLoss}
                  onChange={(event) =>
                    updateConfig("maxDailyLoss", Number(event.target.value))
                  }
                  className={inputClass}
                />
                <p className="text-[11px] text-gray-400">
                  Daily loss limit measured against day-start equity. Allowed:
                  greater than 0% and at most 3.0%. Sample default: 3%.
                </p>
              </div>

              <div className="space-y-2 rounded-lg border border-white/[0.07] bg-[#080d18] p-4">
                <label className="block text-xs font-medium text-gray-200">
                  Maximum Open Trades
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={config.maxOpenTrades}
                  onChange={(event) =>
                    updateConfig("maxOpenTrades", Number(event.target.value))
                  }
                  className={inputClass}
                />
                <p className="text-[11px] text-gray-400">
                  Maximum concurrent open positions. Must be an integer of at
                  least 1. Sample default: 2.
                </p>
              </div>

              <div className="space-y-2 rounded-lg border border-white/[0.07] bg-[#080d18] p-4">
                <label className="block text-xs font-medium text-gray-200">
                  Maximum Trades per Day
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={config.maxTradesPerDay}
                  onChange={(event) =>
                    updateConfig("maxTradesPerDay", Number(event.target.value))
                  }
                  className={inputClass}
                />
                <p className="text-[11px] text-gray-400">
                  Maximum trades allowed per trading day. Must be an integer
                  of at least 1. Sample default: 5.
                </p>
              </div>
            </div>

            {validationErrors.length > 0 && (
              <div className="space-y-1 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                {validationErrors.map((error) => (
                  <div key={error}>• {error}</div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-5">
              <p className="text-xs text-gray-400">
                These values are not connected to broker specifications or
                the trading engine.
              </p>
              <button
                type="submit"
                disabled={validationErrors.length > 0 || !hasUnsavedChanges}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Save Risk Settings
              </button>
            </div>
          </form>
        </section>

        {/* 3. Protection Limits & Current Status */}
        <section className="space-y-4 rounded-xl border border-white/[0.07] bg-[#101827] p-5 lg:p-6">
          <h2 className="text-base font-semibold">
            3. Protection Limits &amp; Current Status
          </h2>

          <div className="grid grid-cols-1 gap-4 text-xs md:grid-cols-3">
            <StatusCard
              title="Daily Loss Protection"
              current={`${dailyLossPct.toFixed(2)}%`}
              limit={`${config.maxDailyLoss}%`}
              reached={dailyLossPct >= config.maxDailyLoss}
            />
            <StatusCard
              title="Open Positions Limit"
              current={String(ACCOUNT.openPositions)}
              limit={String(config.maxOpenTrades)}
              reached={ACCOUNT.openPositions >= config.maxOpenTrades}
            />
            <StatusCard
              title="Daily Trade Count Limit"
              current={String(ACCOUNT.tradesToday)}
              limit={String(config.maxTradesPerDay)}
              reached={ACCOUNT.tradesToday >= config.maxTradesPerDay}
            />
          </div>
        </section>

        {/* 4. Planned Advanced Protections */}
        <section className="space-y-3 rounded-xl border border-white/[0.07] bg-[#101827] p-5 lg:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">
              4. Planned Advanced Protections
            </h2>
            <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-300">
              Not Yet Implemented
            </span>
          </div>

          <p className="text-xs text-gray-400">
            These controls are displayed for planning only. They are not
            editable and are not enforced by this frontend preview.
          </p>

          <div className="grid grid-cols-1 gap-3 text-xs text-gray-400 md:grid-cols-3">
            <div className="rounded-lg border border-white/[0.05] bg-[#080d18] p-3">
              <strong className="mb-1 block text-gray-200">
                Consecutive Loss Limit
              </strong>
              Planned cooldown or pause after consecutive losing trades.
            </div>
            <div className="rounded-lg border border-white/[0.05] bg-[#080d18] p-3">
              <strong className="mb-1 block text-gray-200">
                Per-Instrument Risk Overrides
              </strong>
              Planned symbol-specific risk percentages and position limits.
            </div>
            <div className="rounded-lg border border-white/[0.05] bg-[#080d18] p-3">
              <strong className="mb-1 block text-gray-200">
                Emergency Kill Switch
              </strong>
              Planned execution halt control. No trading execution is available
              in this frontend.
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAdvanced((current) => !current)}
            className="text-xs text-blue-300 hover:text-blue-200"
          >
            {showAdvanced ? "Hide" : "Show"} advanced protection notes
          </button>

          {showAdvanced && (
            <p className="rounded-lg border border-white/[0.05] bg-[#080d18] p-3 text-xs leading-5 text-gray-500">
              Advanced protections are informational placeholders. Changing
              their status here would not activate any trading safeguards.
            </p>
          )}
        </section>

        <p className="text-right text-[11px] text-gray-600">
          Local preview · Sample account context · No backend connection
        </p>
      </main>
    </div>
  );
}
PAGE

echo ""
echo "Phase 5 Risk Management page created successfully."
echo "Created: app/risk/page.tsx"
echo "No existing files or package dependencies were changed."
