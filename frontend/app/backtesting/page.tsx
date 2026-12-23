"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Sidebar from "../components/Sidebar";

const API = "http://127.0.0.1:8000";

const symbols = [
  "Volatility 10 Index",
  "Volatility 25 Index",
  "Volatility 50 Index",
  "Volatility 75 Index",
  "Volatility 100 Index",
];

const timeframes = ["M1", "M5", "M15", "M30", "H1", "H4", "D1"];

const inputClass =
  "w-full rounded-lg border border-white/10 bg-[#080d18] px-3 py-3 text-sm text-white outline-none focus:border-blue-500";

type Candle = {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  spread: number;
};

type BacktestRun = {
  run_id: string;
  strategy_id: string;
  symbol: string;
  timeframe: string;
  status: string;
  created_at?: string;
  completed_at?: string;
  result?: any;
  error?: string;
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-2 block text-xs font-medium text-gray-400">{label}</span>
      {children}
    </label>
  );
}

function Metric({
  label,
  value,
  note,
  color = "text-white",
}: {
  label: string;
  value: string;
  note?: string;
  color?: string;
}) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#101827] p-4">
      <p className="text-xs text-gray-400">{label}</p>
      <p className={`mt-2 text-xl font-semibold ${color}`}>{value}</p>
      {note && <p className="mt-1 text-[11px] text-gray-500">{note}</p>}
    </div>
  );
}

function money(value: number | undefined) {
  if (value === undefined || value === null || !Number.isFinite(Number(value))) return "—";
  return Number(value).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function dateTimestamp(date: string, end = false) {
  const value = Date.parse(`${date}T00:00:00Z`) / 1000;
  return end ? value + 86399 : value;
}

function displayDate(timestamp: number) {
  return new Date(timestamp * 1000).toLocaleString();
}

function errorMessage(data: any, fallback: string) {
  return data?.detail || data?.error || fallback;
}

function ReplayChart({ candles }: { candles: Candle[] }) {
  const visible = candles.slice(-100);

  if (!visible.length) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-gray-500">
        Load historical candles to display the market replay chart.
      </div>
    );
  }

  const low = Math.min(...visible.map((c) => c.low));
  const high = Math.max(...visible.map((c) => c.high));
  const range = high - low || 1;
  const width = 1000;
  const height = 300;
  const step = width / visible.length;
  const y = (price: number) => height - ((price - low) / range) * (height - 20) - 10;

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[280px] min-w-[650px] w-full">
        {[0, 1, 2, 3, 4].map((n) => {
          const lineY = 10 + (height - 20) * (n / 4);
          return <line key={n} x1="0" x2={width} y1={lineY} y2={lineY} stroke="#263244" strokeDasharray="4 5" />;
        })}
        {visible.map((candle, index) => {
          const x = index * step + step / 2;
          const bullish = candle.close >= candle.open;
          const color = bullish ? "#34d399" : "#f87171";
          const bodyTop = y(Math.max(candle.open, candle.close));
          const bodyBottom = y(Math.min(candle.open, candle.close));
          const bodyHeight = Math.max(1.5, bodyBottom - bodyTop);
          return (
            <g key={`${candle.timestamp}-${index}`}>
              <line x1={x} x2={x} y1={y(candle.high)} y2={y(candle.low)} stroke={color} strokeWidth="1.2" />
              <rect
                x={x - Math.max(1, step * 0.28)}
                y={bodyTop}
                width={Math.max(2, step * 0.56)}
                height={bodyHeight}
                fill={color}
                rx="1"
              />
            </g>
          );
        })}
      </svg>
      <div className="mt-2 flex justify-between text-[11px] text-gray-500">
        <span>{displayDate(visible[0].timestamp)}</span>
        <span>{displayDate(visible[visible.length - 1].timestamp)}</span>
      </div>
    </div>
  );
}

export default function BacktestingPage() {
  const [symbol, setSymbol] = useState("Volatility 25 Index");
  const [timeframe, setTimeframe] = useState("M1");
  const [startDate, setStartDate] = useState("2026-12-21");
  const [endDate, setEndDate] = useState("2026-12-22");

  const [startingBalance, setStartingBalance] = useState("10000");
  const [volume, setVolume] = useState("1");
  const [contractSize, setContractSize] = useState("1");
  const [pointSize, setPointSize] = useState("0.01");
  const [slippage, setSlippage] = useState("0");
  const [commission, setCommission] = useState("0");
  const [leverage, setLeverage] = useState("100");
  const [maxOpen, setMaxOpen] = useState("2");
  const [maxDailyTrades, setMaxDailyTrades] = useState("5");
  const [dailyLoss, setDailyLoss] = useState("3");
  const [stopDistance, setStopDistance] = useState("");
  const [targetDistance, setTargetDistance] = useState("");

  const [candles, setCandles] = useState<Candle[]>([]);
  const [coverage, setCoverage] = useState<any>(null);
  const [downloadId, setDownloadId] = useState("");
  const [downloadStatus, setDownloadStatus] = useState<any>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [loadingRuns, setLoadingRuns] = useState(false);
  const [runs, setRuns] = useState<BacktestRun[]>([]);
  const [selectedRun, setSelectedRun] = useState<BacktestRun | null>(null);
  const [activeTab, setActiveTab] = useState<"closed" | "open" | "rejected">("closed");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const startTimestamp = useMemo(() => dateTimestamp(startDate), [startDate]);
  const endTimestamp = useMemo(() => dateTimestamp(endDate, true), [endDate]);

  const loadCandles = useCallback(async () => {
    if (!startDate || !endDate || startTimestamp > endTimestamp) return;
    setLoadingData(true);
    setError("");
    try {
      const query = new URLSearchParams({
        symbol,
        timeframe,
        start_timestamp: String(startTimestamp),
        end_timestamp: String(endTimestamp),
      });
      const response = await fetch(`${API}/api/backtesting/data/candles?${query}`);
      const data = await response.json();
      if (!response.ok) throw new Error(errorMessage(data, "Unable to load historical candles."));
      setCandles(data.candles || []);
      setCoverage(data.coverage || null);
      setNotice(`${data.count || 0} stored candles loaded for this selection.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load historical data.");
      setCandles([]);
      setCoverage(null);
    } finally {
      setLoadingData(false);
    }
  }, [symbol, timeframe, startDate, endDate, startTimestamp, endTimestamp]);

  const loadRuns = useCallback(async () => {
    setLoadingRuns(true);
    try {
      const response = await fetch(`${API}/api/backtesting/runs?limit=50`);
      const data = await response.json();
      if (!response.ok) throw new Error(errorMessage(data, "Unable to load saved runs."));
      setRuns(data.runs || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load saved runs.");
    } finally {
      setLoadingRuns(false);
    }
  }, []);

  useEffect(() => {
    loadRuns();
  }, [loadRuns]);

  useEffect(() => {
    if (!downloadId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    const checkStatus = async () => {
      try {
        const response = await fetch(`${API}/api/backtesting/data/status/${downloadId}`);
        const data = await response.json();
        if (!response.ok) throw new Error(errorMessage(data, "Unable to check download status."));
        if (cancelled) return;
        setDownloadStatus(data);

        if (data.status === "complete") {
          setNotice("Historical download completed. Loading the stored candles.");
          setDownloadId("");
          await loadCandles();
          return;
        }
        if (data.status === "failed" || data.status === "cancelled") {
          setError(data.error || "Historical download did not complete.");
          setDownloadId("");
          return;
        }
        timer = setTimeout(checkStatus, 2000);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Download status check failed.");
          timer = setTimeout(checkStatus, 4000);
        }
      }
    };

    checkStatus();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [downloadId, loadCandles]);

  async function requestHistoricalData() {
    setError("");
    setNotice("");
    setDownloadStatus(null);
    if (!startDate || !endDate || startDate > endDate) {
      setError("Choose a valid historical date range.");
      return;
    }

    setLoadingData(true);
    try {
      const response = await fetch(`${API}/api/backtesting/data/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol, timeframe, start_date: startDate, end_date: endDate }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(errorMessage(data, "Unable to request historical data."));
      setDownloadStatus(data);
      setDownloadId(data.download_id);
      setNotice("Historical data request queued. The MT5 EA must be running to process it.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Historical data request failed.");
    } finally {
      setLoadingData(false);
    }
  }

  const performance = selectedRun?.result?.performance;
  const execution = selectedRun?.result?.execution;
  const replay = selectedRun?.result?.replay;

  const trades = execution?.trades || [];
  const openPositions = execution?.open_positions || [];
  const rejectedSignals = replay?.signals?.filter((item: any) => item.status !== "eligible") || [];

  const visibleTrades =
    activeTab === "closed" ? trades :
    activeTab === "open" ? openPositions : rejectedSignals;

  async function inspectRun(run: BacktestRun) {
    setError("");
    try {
      const response = await fetch(`${API}/api/backtesting/runs/${run.run_id}`);
      const data = await response.json();
      if (!response.ok) throw new Error(errorMessage(data, "Unable to retrieve this run."));
      setSelectedRun(data.run);
      setActiveTab("closed");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to retrieve this run.");
    }
  }

  const executionFields = [
    ["Starting balance ($)", startingBalance, setStartingBalance],
    ["Volume (lots)", volume, setVolume],
    ["Contract size", contractSize, setContractSize],
    ["Point size", pointSize, setPointSize],
    ["Slippage (points)", slippage, setSlippage],
    ["Commission per lot ($)", commission, setCommission],
    ["Leverage", leverage, setLeverage],
    ["Maximum open positions", maxOpen, setMaxOpen],
    ["Maximum trades per day", maxDailyTrades, setMaxDailyTrades],
    ["Daily loss limit (%)", dailyLoss, setDailyLoss],
  ] as const;

  return (
    <div className="min-h-screen bg-[#0a101d] text-slate-100">
      <Sidebar />
      <main className="ml-0 min-h-screen p-5 lg:ml-[250px] lg:p-8">
        <div className="mx-auto max-w-[1600px] space-y-6">
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold text-white">Backtesting</h1>
              <p className="mt-2 text-sm text-gray-400">
                Historical market simulation, execution analysis and strategy evaluation.
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-[#101827] px-4 py-3 text-xs text-gray-400">
              Universal simulation engine
            </div>
          </header>

          <div className="rounded-xl border border-blue-500/20 bg-blue-500/[0.06] p-4 text-sm text-blue-200">
            Backtests use stored historical candles and simulated execution only. They do not submit
            orders to your MT5 account or live-trading command queue.
          </div>

          {(error || notice) && (
            <div className={`rounded-lg border p-3 text-sm ${error ? "border-red-500/30 bg-red-500/10 text-red-300" : "border-emerald-500/20 bg-emerald-500/[0.07] text-emerald-300"}`}>
              {error || notice}
            </div>
          )}

          <section className="rounded-xl border border-white/[0.07] bg-[#101827] p-5">
            <div className="mb-5">
              <h2 className="font-semibold text-white">Historical Data</h2>
              <p className="mt-1 text-sm text-gray-400">
                Load candles already stored locally or request additional history from MT5.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Instrument">
                <select className={inputClass} value={symbol} onChange={(e) => setSymbol(e.target.value)}>
                  {symbols.map((item) => <option key={item}>{item}</option>)}
                </select>
              </Field>
              <Field label="Timeframe">
                <select className={inputClass} value={timeframe} onChange={(e) => setTimeframe(e.target.value)}>
                  {timeframes.map((item) => <option key={item}>{item}</option>)}
                </select>
              </Field>
              <Field label="Start date">
                <input className={inputClass} type="date" value={startDate} max={endDate} onChange={(e) => setStartDate(e.target.value)} />
              </Field>
              <Field label="End date">
                <input className={inputClass} type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
              </Field>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" onClick={loadCandles} disabled={loadingData || !!downloadId}
                className="rounded-lg border border-white/10 bg-white/[0.05] px-4 py-2.5 text-sm text-white hover:bg-white/10 disabled:opacity-50">
                {loadingData ? "Loading..." : "Load Stored History"}
              </button>
              <button type="button" onClick={requestHistoricalData} disabled={loadingData || !!downloadId}
                className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50">
                {downloadId ? "Downloading..." : "Request History from MT5"}
              </button>
            </div>

            {downloadStatus && (
              <div className="mt-4 rounded-lg border border-white/[0.07] bg-[#080d18] p-4 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="text-gray-300">Download status: {downloadStatus.status}</span>
                  <span className="text-gray-400">
                    {downloadStatus.completed_batches ?? 0} / {downloadStatus.total_batches ?? "—"} batches
                  </span>
                </div>
                {downloadStatus.total_batches > 0 && (
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-blue-500" style={{
                      width: `${Math.min(100, ((downloadStatus.completed_batches || 0) / downloadStatus.total_batches) * 100)}%`
                    }} />
                  </div>
                )}
                <p className="mt-2 text-xs text-gray-500">
                  The MT5 EA must be online and polling the backtesting history queue.
                </p>
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-5 text-xs text-gray-400">
              <span>Loaded candles: <strong className="text-white">{candles.length.toLocaleString()}</strong></span>
              <span>Selected: <strong className="text-white">{symbol} · {timeframe}</strong></span>
              {coverage && <span>Stored coverage available</span>}
            </div>
          </section>

          <section className="rounded-xl border border-white/[0.07] bg-[#101827] p-5">
            <div className="mb-5">
              <h2 className="font-semibold text-white">Execution Configuration</h2>
              <p className="mt-1 text-sm text-gray-400">
                These settings map directly to the execution simulator configuration.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {executionFields.map(([label, value, setter]) => (
                <Field key={label} label={label}>
                  <input className={inputClass} type="number" min="0" step="any"
                    value={value} onChange={(e) => setter(e.target.value)} />
                </Field>
              ))}
              <Field label="Stop-loss distance (price units, optional)">
                <input className={inputClass} type="number" min="0" step="any" placeholder="Not set"
                  value={stopDistance} onChange={(e) => setStopDistance(e.target.value)} />
              </Field>
              <Field label="Take-profit distance (price units, optional)">
                <input className={inputClass} type="number" min="0" step="any" placeholder="Not set"
                  value={targetDistance} onChange={(e) => setTargetDistance(e.target.value)} />
              </Field>
            </div>

            <div className="mt-5 rounded-lg border border-amber-500/20 bg-amber-500/[0.06] p-3 text-xs leading-5 text-amber-200">
              Position sizing currently uses fixed volume. Contract size and point size must match
              the selected instrument. Risk-percentage sizing and automatic risk/reward sizing are
              not yet implemented in the simulator.
            </div>
          </section>

          <section className="rounded-xl border border-amber-500/20 bg-[#101827] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-white">Strategy Availability</h2>
                <p className="mt-1 text-sm text-gray-400">
                  The universal engine is ready to accept strategies through its strategy interface.
                </p>
              </div>
              <span className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                Awaiting strategy registration
              </span>
            </div>
            <p className="mt-3 text-sm text-gray-400">
              No strategy is currently registered with the backend. Strategy development and
              registration will enable the Run Backtest action. No placeholder strategy or
              fabricated result is offered here.
            </p>
            <button type="button" disabled
              className="mt-4 cursor-not-allowed rounded-lg bg-blue-600/40 px-5 py-3 text-sm font-medium text-white/60">
              Run Backtest — Unavailable
            </button>
          </section>

          <section>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-white">Performance Overview</h2>
              <span className="text-xs text-gray-500">
                {selectedRun ? `${selectedRun.symbol} · ${selectedRun.timeframe} · ${selectedRun.strategy_id}` : "Select a completed run"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              <Metric label="Net Profit" value={money(performance?.net_profit)} color="text-emerald-400" />
              <Metric label="Win Rate" value={performance ? `${Number(performance.win_rate_percent).toFixed(2)}%` : "—"} />
              <Metric label="Profit Factor" value={performance?.profit_factor == null ? "—" : Number(performance.profit_factor).toFixed(2)} />
              <Metric label="Maximum Drawdown" value={money(performance?.max_drawdown)} color="text-amber-400" />
              <Metric label="Closed Trades" value={performance ? String(performance.total_trades) : "—"} />
              <Metric label="Ending Balance" value={money(performance?.ending_balance)} />
              <Metric label="Ending Equity" value={money(performance?.ending_equity)} />
              <Metric label="Rejected Signals" value={performance ? String(performance.rejected_signals) : "—"} />
            </div>
          </section>

          <section className="space-y-4 rounded-xl border border-white/[0.07] bg-[#101827] p-5">
            <div>
              <h2 className="font-semibold text-white">Historical Market Replay</h2>
              <p className="mt-1 text-sm text-gray-400">
                Actual stored OHLC candles for the selected instrument and timeframe.
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-[#080d18] p-3">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-white">{symbol} · {timeframe}</span>
                <span className="text-gray-400">{candles.length.toLocaleString()} candles loaded</span>
              </div>
              <ReplayChart candles={candles} />
              <div className="mt-2 flex gap-4 text-xs text-gray-400">
                <span><span className="text-emerald-400">■</span> Bullish candle</span>
                <span><span className="text-red-400">■</span> Bearish candle</span>
              </div>
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-white/[0.07] bg-[#101827]">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] p-5">
              <div>
                <h2 className="font-semibold text-white">Simulated Trade Records</h2>
                <p className="mt-1 text-sm text-gray-400">Trades and positions from the selected saved backtest.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {(["closed", "open", "rejected"] as const).map((tab) => (
                  <button key={tab} type="button" onClick={() => setActiveTab(tab)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${activeTab === tab ? "bg-blue-600 text-white" : "bg-white/[0.04] text-gray-400 hover:text-white"}`}>
                    {tab} ({tab === "closed" ? trades.length : tab === "open" ? openPositions.length : rejectedSignals.length})
                  </button>
                ))}
              </div>
            </div>

            {!selectedRun || visibleTrades.length === 0 ? (
              <div className="flex min-h-[130px] flex-col items-center justify-center px-5 text-center">
                <p className="text-sm font-medium text-gray-300">No {activeTab} records</p>
                <p className="mt-1 text-xs text-gray-500">
                  Select a completed backtest run to inspect its records.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-left text-xs">
                  <thead className="border-b border-white/[0.07] bg-[#080d18]/60 text-gray-400">
                    <tr>
                      {(activeTab === "closed"
                        ? ["ID", "Direction", "Volume", "Entry", "Exit", "Gross P&L", "Net P&L", "Exit reason"]
                        : activeTab === "open"
                        ? ["ID", "Direction", "Volume", "Entry", "Stop loss", "Take profit", "Margin"]
                        : ["Signal", "Generated at", "Eligible from", "Status"]
                      ).map((heading) => <th key={heading} className="px-4 py-3 font-medium">{heading}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {visibleTrades.map((trade: any, index: number) => (
                      <tr key={trade.position_id ?? index} className="hover:bg-white/[0.03]">
                        {activeTab === "closed" ? (
                          <>
                            <td className="px-4 py-3 text-gray-300">{trade.position_id}</td>
                            <td className="px-4 py-3">{trade.side}</td>
                            <td className="px-4 py-3">{trade.volume}</td>
                            <td className="px-4 py-3">{Number(trade.entry_price).toFixed(3)}<div className="text-gray-500">{displayDate(trade.entry_timestamp)}</div></td>
                            <td className="px-4 py-3">{Number(trade.exit_price).toFixed(3)}<div className="text-gray-500">{displayDate(trade.exit_timestamp)}</div></td>
                            <td className="px-4 py-3">{money(trade.gross_profit)}</td>
                            <td className={`px-4 py-3 font-medium ${trade.net_profit >= 0 ? "text-emerald-400" : "text-red-400"}`}>{money(trade.net_profit)}</td>
                            <td className="px-4 py-3 text-gray-300">{trade.exit_reason}</td>
                          </>
                        ) : activeTab === "open" ? (
                          <>
                            <td className="px-4 py-3">{trade.position_id}</td>
                            <td className="px-4 py-3">{trade.side}</td>
                            <td className="px-4 py-3">{trade.volume}</td>
                            <td className="px-4 py-3">{Number(trade.entry_price).toFixed(3)}</td>
                            <td className="px-4 py-3">{trade.stop_loss ?? "—"}</td>
                            <td className="px-4 py-3">{trade.take_profit ?? "—"}</td>
                            <td className="px-4 py-3">{money(trade.margin_used)}</td>
                          </>
                        ) : (
                          <>
                            <td className="px-4 py-3">{trade.signal?.side || "—"}</td>
                            <td className="px-4 py-3">{trade.generated_at ? displayDate(trade.generated_at) : "—"}</td>
                            <td className="px-4 py-3">{trade.eligible_from ? displayDate(trade.eligible_from) : "—"}</td>
                            <td className="px-4 py-3">{trade.status}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="overflow-hidden rounded-xl border border-white/[0.07] bg-[#101827]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] p-5">
              <div>
                <h2 className="font-semibold text-white">Saved Backtest Runs</h2>
                <p className="mt-1 text-sm text-gray-400">Previously completed and persisted engine runs.</p>
              </div>
              <button type="button" onClick={loadRuns} disabled={loadingRuns}
                className="rounded-lg border border-white/10 px-3 py-2 text-xs text-gray-300 hover:bg-white/[0.05] disabled:opacity-50">
                {loadingRuns ? "Refreshing..." : "Refresh Runs"}
              </button>
            </div>
            {runs.length === 0 ? (
              <p className="p-8 text-center text-sm text-gray-500">No saved backtest runs yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[650px] text-left text-xs">
                  <thead className="bg-[#080d18]/60 text-gray-400">
                    <tr>
                      {["Run ID", "Strategy", "Instrument", "Timeframe", "Status", "Action"].map((heading) =>
                        <th key={heading} className="px-4 py-3 font-medium">{heading}</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {runs.map((run) => (
                      <tr key={run.run_id} className="hover:bg-white/[0.03]">
                        <td className="px-4 py-3 font-mono text-gray-400">{run.run_id.slice(0, 8)}</td>
                        <td className="px-4 py-3 text-gray-200">{run.strategy_id}</td>
                        <td className="px-4 py-3">{run.symbol}</td>
                        <td className="px-4 py-3">{run.timeframe}</td>
                        <td className="px-4 py-3">{run.status}</td>
                        <td className="px-4 py-3">
                          <button type="button" onClick={() => inspectRun(run)}
                            className="text-blue-300 hover:text-blue-200">View results</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <p className="text-right text-[11px] text-gray-500">
            Historical data and saved results are retrieved from the backtesting API. All orders are simulated.
          </p>
        </div>
      </main>
    </div>
  );
}
