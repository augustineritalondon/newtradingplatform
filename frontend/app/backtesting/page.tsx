"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CandlestickSeries, LineSeries, ColorType, createChart, createSeriesMarkers } from "lightweight-charts";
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
  start_timestamp: number;
  end_timestamp: number;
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

function calculateEma(values: number[], period: number): (number | null)[] {
  const output: (number | null)[] = values.map(() => null);
  if (values.length < period) return output;

  let current = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  output[period - 1] = current;

  const alpha = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    current = alpha * values[i] + (1 - alpha) * current;
    output[i] = current;
  }

  return output;
}

function ReplayChart({
  candles,
  warmupCandles,
  h4Candles,
  trades,
  openPositions,
  loading,
}: {
  candles: Candle[];
  warmupCandles: Candle[];
  h4Candles: Candle[];
  trades: any[];
  openPositions: any[];
  loading: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<any>(null);
  const seriesRef = useRef<any>(null);
  const ema9SeriesRef = useRef<any>(null);
  const ema21SeriesRef = useRef<any>(null);
  const markersRef = useRef<any>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const safeIndex = Math.min(currentIndex, Math.max(0, candles.length - 1));
  const visibleCandles = candles.slice(0, safeIndex + 1);
  const currentCandle = visibleCandles[visibleCandles.length - 1];

  const h4Trend = useMemo(() => {
    if (!currentCandle || !h4Candles.length) {
      return { direction: "WAITING", fast: null as number | null, slow: null as number | null };
    }

    // Match the backend replay rule: only use H4 candles fully closed
    // by the close of the current M15 replay candle.
    const decisionClose = currentCandle.timestamp + 900;
    const closedH4 = h4Candles
      .filter((candle) => candle.timestamp + 14400 <= decisionClose)
      .sort((a, b) => a.timestamp - b.timestamp);

    const closes = closedH4.map((candle) => candle.close);
    const fastValues = calculateEma(closes, 9);
    const slowValues = calculateEma(closes, 21);
    const fast = fastValues[fastValues.length - 1];
    const slow = slowValues[slowValues.length - 1];

    if (fast === null || slow === null || fast === undefined || slow === undefined) {
      return { direction: "INSUFFICIENT DATA", fast: null, slow: null };
    }

    return {
      direction: fast > slow ? "BULLISH" : fast < slow ? "BEARISH" : "NEUTRAL",
      fast,
      slow,
    };
  }, [currentCandle, h4Candles]);

  // Keep the chart mounted while replay data is loading.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      autoSize: true,
      height: 420,
      layout: {
        background: { type: ColorType.Solid, color: "#080d18" },
        textColor: "#94a3b8",
      },
      grid: {
        vertLines: { color: "#1e293b" },
        horzLines: { color: "#1e293b" },
      },
      rightPriceScale: {
        borderColor: "#334155",
        visible: true,
      },
      timeScale: {
        borderColor: "#334155",
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 8,
      },
      crosshair: { mode: 1 },
    });

    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#34d399",
      downColor: "#f87171",
      borderUpColor: "#34d399",
      borderDownColor: "#f87171",
      wickUpColor: "#34d399",
      wickDownColor: "#f87171",
    });

    const ema9 = chart.addSeries(LineSeries, {
      color: "#38bdf8",
      lineWidth: 2,
      title: "EMA 9",
      priceLineVisible: false,
      lastValueVisible: true,
    });

    const ema21 = chart.addSeries(LineSeries, {
      color: "#f59e0b",
      lineWidth: 2,
      title: "EMA 21",
      priceLineVisible: false,
      lastValueVisible: true,
    });

    chartRef.current = chart;
    seriesRef.current = series;
    ema9SeriesRef.current = ema9;
    ema21SeriesRef.current = ema21;
    markersRef.current = createSeriesMarkers(series, []);

    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      ema9SeriesRef.current = null;
      ema21SeriesRef.current = null;
      markersRef.current = null;
    };
  }, []);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentIndex(0);
  }, [candles]);

  useEffect(() => {
    if (!seriesRef.current || !ema9SeriesRef.current || !ema21SeriesRef.current || !markersRef.current) return;

    if (!candles.length) {
      seriesRef.current.setData([]);
      ema9SeriesRef.current.setData([]);
      ema21SeriesRef.current.setData([]);
      markersRef.current.setMarkers([]);
      return;
    }

    const safeVisibleIndex = Math.min(currentIndex, candles.length - 1);
    const visible = candles.slice(0, safeVisibleIndex + 1);

    const chartData = visible.map((candle) => ({
      time: candle.timestamp as any,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
    }));

    seriesRef.current.setData(chartData);

    // Calculate indicators over warm-up plus replay candles, but only
    // display points belonging to the visible replay candles.
    const combined = [...warmupCandles, ...visible].sort(
      (a, b) => a.timestamp - b.timestamp
    );
    const closes = combined.map((candle) => candle.close);
    const ema9 = calculateEma(closes, 9);
    const ema21 = calculateEma(closes, 21);
    const replayTimes = new Set(visible.map((candle) => candle.timestamp));

    const ema9Data = combined.flatMap((candle, index) =>
      replayTimes.has(candle.timestamp) && ema9[index] !== null
        ? [{ time: candle.timestamp as any, value: ema9[index] as number }]
        : []
    );

    const ema21Data = combined.flatMap((candle, index) =>
      replayTimes.has(candle.timestamp) && ema21[index] !== null
        ? [{ time: candle.timestamp as any, value: ema21[index] as number }]
        : []
    );

    ema9SeriesRef.current.setData(ema9Data);
    ema21SeriesRef.current.setData(ema21Data);

    const visibleTimes = new Set(visible.map((candle) => candle.timestamp));
    const markers: any[] = [];

    for (const trade of trades || []) {
      const side = String(trade.side || "").toUpperCase();
      const buy = side === "BUY";
      const entryTime = Number(trade.entry_timestamp);
      const exitTime = Number(trade.exit_timestamp);
      const entryPrice = Number(trade.entry_price);
      const exitPrice = Number(trade.exit_price);
      const positionId = trade.position_id ?? "";

      if (visibleTimes.has(entryTime) && Number.isFinite(entryPrice)) {
        markers.push({
          time: entryTime as any,
          position: buy ? "belowBar" : "aboveBar",
          color: buy ? "#34d399" : "#f87171",
          shape: buy ? "arrowUp" : "arrowDown",
          text: `${side} #${positionId} @ ${entryPrice.toFixed(3)}`,
        });
      }

      if (visibleTimes.has(exitTime) && Number.isFinite(exitPrice)) {
        const profit = Number(trade.net_profit || 0);
        markers.push({
          time: exitTime as any,
          position: buy ? "aboveBar" : "belowBar",
          color: profit >= 0 ? "#34d399" : "#f87171",
          shape: "circle",
          text: `EXIT ${profit >= 0 ? "+" : ""}${profit.toFixed(2)} @ ${exitPrice.toFixed(3)}`,
        });
      }
    }

    for (const position of openPositions || []) {
      const side = String(position.side || "").toUpperCase();
      const entryTime = Number(position.entry_timestamp);
      const entryPrice = Number(position.entry_price);

      if (visibleTimes.has(entryTime) && Number.isFinite(entryPrice)) {
        markers.push({
          time: entryTime as any,
          position: side === "BUY" ? "belowBar" : "aboveBar",
          color: "#60a5fa",
          shape: side === "BUY" ? "arrowUp" : "arrowDown",
          text: `${side} OPEN #${position.position_id ?? ""} @ ${entryPrice.toFixed(3)}`,
        });
      }
    }

    markers.sort((a, b) => Number(a.time) - Number(b.time));
    markersRef.current.setMarkers(markers);

    const last = visible.length;
    chartRef.current?.timeScale().setVisibleLogicalRange({
      from: Math.max(0, last - 100),
      to: Math.max(100, last + 8),
    });
  }, [candles, warmupCandles, currentIndex, trades, openPositions]);

  useEffect(() => {
    if (!isPlaying || candles.length < 2) return;

    const timer = window.setInterval(() => {
      setCurrentIndex((previous) => {
        if (previous >= candles.length - 1) {
          setIsPlaying(false);
          return previous;
        }
        return previous + 1;
      });
    }, Math.max(80, 700 / speed));

    return () => window.clearInterval(timer);
  }, [isPlaying, speed, candles.length]);

  const lastIndex = Math.max(0, candles.length - 1);
  const progress = candles.length ? ((safeIndex + 1) / candles.length) * 100 : 0;
  const trendColor =
    h4Trend.direction === "BULLISH"
      ? "text-emerald-300 border-emerald-500/30 bg-emerald-500/[0.08]"
      : h4Trend.direction === "BEARISH"
      ? "text-red-300 border-red-500/30 bg-red-500/[0.08]"
      : "text-amber-200 border-amber-500/30 bg-amber-500/[0.08]";

  return (
    <div className="min-w-0 space-y-3">
      {h4Candles.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-[1.2fr_1fr_1fr]">
          <div className="rounded-lg border border-white/[0.08] bg-[#101827] p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500">H4 trend direction</p>
            <div className={`mt-2 inline-flex rounded-md border px-3 py-1.5 text-sm font-bold tracking-wide ${trendColor}`}>
              {h4Trend.direction}
            </div>
            <p className="mt-2 text-[10px] text-gray-500">Based on closed H4 candles only</p>
          </div>
          <div className="rounded-lg border border-white/[0.08] bg-[#101827] p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500">H4 EMA 9</p>
            <p className="mt-2 text-lg font-semibold text-sky-300">
              {h4Trend.fast === null ? "—" : h4Trend.fast.toFixed(3)}
            </p>
          </div>
          <div className="rounded-lg border border-white/[0.08] bg-[#101827] p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500">H4 EMA 21</p>
            <p className="mt-2 text-lg font-semibold text-amber-300">
              {h4Trend.slow === null ? "—" : h4Trend.slow.toFixed(3)}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4 text-xs">
        <span className="font-semibold text-sky-300">━ EMA 9</span>
        <span className="font-semibold text-amber-300">━ EMA 21</span>
        <span className="text-gray-500">M15 chart indicators</span>
      </div>

      <div className="relative h-[420px] w-full overflow-hidden rounded-lg">
        <div ref={containerRef} className="h-full w-full" />

        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#080d18]/90 text-sm text-gray-400">
            Loading candles for this backtest…
          </div>
        )}

        {!loading && !candles.length && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#080d18] text-sm text-gray-500">
            No stored candles are available for this saved run.
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            if (safeIndex >= lastIndex) setCurrentIndex(0);
            setIsPlaying(true);
          }}
          disabled={loading || candles.length < 2 || isPlaying}
          className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
        >
          Play
        </button>

        <button
          type="button"
          onClick={() => setIsPlaying(false)}
          disabled={!isPlaying}
          className="rounded-lg border border-white/10 px-4 py-2 text-xs text-gray-200 hover:bg-white/[0.06] disabled:opacity-40"
        >
          Pause
        </button>

        <button
          type="button"
          onClick={() => {
            setIsPlaying(false);
            setCurrentIndex(0);
          }}
          disabled={loading || !candles.length}
          className="rounded-lg border border-white/10 px-4 py-2 text-xs text-gray-200 hover:bg-white/[0.06] disabled:opacity-40"
        >
          Reset
        </button>

        <button
          type="button"
          onClick={() => setCurrentIndex((value) => Math.min(lastIndex, value + 1))}
          disabled={loading || isPlaying || safeIndex >= lastIndex}
          className="rounded-lg border border-white/10 px-4 py-2 text-xs text-gray-200 hover:bg-white/[0.06] disabled:opacity-40"
        >
          Next candle
        </button>

        <label className="ml-auto flex items-center gap-2 text-xs text-gray-400">
          Speed
          <select
            value={speed}
            onChange={(event) => setSpeed(Number(event.target.value))}
            className="rounded-md border border-white/10 bg-[#101827] px-2 py-2 text-gray-200"
          >
            {[1, 2, 5, 10].map((value) => (
              <option key={value} value={value}>{value}x</option>
            ))}
          </select>
        </label>
      </div>

      <input
        type="range"
        min={0}
        max={lastIndex}
        value={safeIndex}
        disabled={loading || !candles.length}
        onChange={(event) => {
          setIsPlaying(false);
          setCurrentIndex(Number(event.target.value));
        }}
        className="w-full accent-blue-500"
      />

      <div className="flex justify-between text-[11px] text-gray-500">
        <span>{candles.length ? displayDate(candles[0].timestamp) : "—"}</span>
        <span>{candles.length ? `${safeIndex + 1} / ${candles.length} candles` : "0 candles"}</span>
        <span>{candles.length ? displayDate(candles[safeIndex].timestamp) : "—"}</span>
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
        <div className="h-full rounded-full bg-blue-500" style={{ width: `${progress}%` }} />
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
  const [replayCandles, setReplayCandles] = useState<Candle[]>([]);
  const [replayWarmupCandles, setReplayWarmupCandles] = useState<Candle[]>([]);
  const [replayH4Candles, setReplayH4Candles] = useState<Candle[]>([]);
  const [replayLoading, setReplayLoading] = useState(false);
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
  const [strategyConfig, setStrategyConfig] = useState<any>(null);
  const [strategyLoading, setStrategyLoading] = useState(true);
  const [runningBacktest, setRunningBacktest] = useState(false);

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

  useEffect(() => {
    void loadCandles();
  }, [loadCandles]);

  useEffect(() => {
    if (!selectedRun) {
      setReplayCandles([]);
      setReplayWarmupCandles([]);
      setReplayH4Candles([]);
      return;
    }

    const run = selectedRun;
    let cancelled = false;

    async function fetchCandleSet(
      entryTimeframe: string,
      start: number,
      end: number
    ): Promise<Candle[]> {
      const query = new URLSearchParams({
        symbol: run.symbol,
        timeframe: entryTimeframe,
        start_timestamp: String(start),
        end_timestamp: String(end),
      });

      const response = await fetch(`${API}/api/backtesting/data/candles?${query}`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(errorMessage(data, `Unable to load ${entryTimeframe} replay history.`));
      }

      return data.candles || [];
    }

    async function loadRunCandles() {
      setReplayLoading(true);
      setReplayCandles([]);
      setReplayWarmupCandles([]);
      setReplayH4Candles([]);

      try {
        const isEmaScalp = run.strategy_id === "scalping";
        const mainPromise = fetchCandleSet(
          run.timeframe,
          run.start_timestamp,
          run.end_timestamp
        );

        if (!isEmaScalp) {
          const mainCandles = await mainPromise;
          if (!cancelled) setReplayCandles(mainCandles);
          return;
        }

        const warmupStart = Math.max(0, run.start_timestamp - 22 * 900);
        const h4WarmupStart = Math.max(0, run.start_timestamp - 22 * 14400);

        const [mainCandles, warmupCandles, h4Candles] = await Promise.all([
          mainPromise,
          fetchCandleSet("M15", warmupStart, run.start_timestamp - 1),
          fetchCandleSet("H4", h4WarmupStart, run.end_timestamp),
        ]);

        if (!cancelled) {
          setReplayCandles(mainCandles);
          setReplayWarmupCandles(warmupCandles);
          setReplayH4Candles(h4Candles);
        }
      } catch (err) {
        if (!cancelled) {
          setReplayCandles([]);
          setReplayWarmupCandles([]);
          setReplayH4Candles([]);
          setError(err instanceof Error ? err.message : "Unable to load replay candles.");
        }
      } finally {
        if (!cancelled) setReplayLoading(false);
      }
    }

    void loadRunCandles();

    return () => {
      cancelled = true;
    };
  }, [
    selectedRun?.run_id,
    selectedRun?.strategy_id,
    selectedRun?.symbol,
    selectedRun?.timeframe,
    selectedRun?.start_timestamp,
    selectedRun?.end_timestamp,
  ]);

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
    let cancelled = false;
    async function loadStrategyConfig() {
      setStrategyLoading(true);
      try {
        const response = await fetch(`${API}/api/strategies/active`);
        const data = await response.json();
        if (!response.ok) throw new Error(errorMessage(data, "Unable to load strategy settings."));
        if (!cancelled) setStrategyConfig(data);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load strategy settings.");
      } finally {
        if (!cancelled) setStrategyLoading(false);
      }
    }
    loadStrategyConfig();
    return () => { cancelled = true; };
  }, []);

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

  function shiftDate(value: string, days: number) {
    const date = new Date(`${value}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  async function requestEmaHistory(entryTimeframe: "M15" | "H4") {
    setError("");
    setNotice("");
    setDownloadStatus(null);

    if (!startDate || !endDate || startDate > endDate) {
      setError("Choose a valid historical date range first.");
      return;
    }

    setLoadingData(true);
    try {
      const requestStart = shiftDate(startDate, entryTimeframe === "M15" ? -1 : -5);
      const response = await fetch(`${API}/api/backtesting/data/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol,
          timeframe: entryTimeframe,
          start_date: requestStart,
          end_date: endDate,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(errorMessage(data, `Unable to request ${entryTimeframe} history.`));

      setTimeframe("M15");
      setDownloadStatus(data);
      setDownloadId(data.download_id);
      setNotice(`${entryTimeframe} history queued from ${requestStart} to ${endDate}. Keep the MT5 EA online.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Unable to request ${entryTimeframe} history.`);
    } finally {
      setLoadingData(false);
    }
  }

  async function runEmaBacktest() {
    setError("");
    setNotice("");

    if (!startDate || !endDate || startDate > endDate) {
      setError("Choose a valid backtest date range.");
      return;
    }
    if (timeframe !== "M15") {
      setError("EMA Scalp V1 uses M15 entry candles. Select M15 before running.");
      return;
    }

    setRunningBacktest(true);
    try {
      const response = await fetch(`${API}/api/backtesting/runs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          strategy_id: "scalping",
          symbol,
          timeframe: "M15",
          start_timestamp: startTimestamp,
          end_timestamp: endTimestamp,
          execution: {
            starting_balance: Number(startingBalance),
            volume: Number(volume),
            contract_size: Number(contractSize),
            point_size: Number(pointSize),
            slippage_points: Number(slippage),
            commission_per_lot: Number(commission),
            leverage: Number(leverage),
            max_open_positions: Number(maxOpen),
            max_trades_per_day: Number(maxDailyTrades),
            daily_loss_limit_percent: Number(dailyLoss),
            stop_loss_distance: stopDistance ? Number(stopDistance) : null,
            take_profit_distance: targetDistance ? Number(targetDistance) : null,
          },
        }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(errorMessage(data, "EMA Scalp V1 backtest failed."));
      if (!data.run) throw new Error("The backtesting API returned no run result.");

      setSelectedRun(data.run);
      setActiveTab("closed");
      await loadRuns();
      setNotice("EMA Scalp V1 backtest completed. All trades were simulated; no MT5 orders were sent.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "EMA Scalp V1 backtest failed.");
    } finally {
      setRunningBacktest(false);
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
              <button type="button" onClick={() => requestEmaHistory("M15")} disabled={loadingData || !!downloadId}
                className="rounded-lg border border-cyan-500/30 bg-cyan-500/[0.08] px-4 py-2.5 text-sm text-cyan-200 hover:bg-cyan-500/[0.14] disabled:opacity-50">
                Request EMA M15 History + Warm-up
              </button>
              <button type="button" onClick={() => requestEmaHistory("H4")} disabled={loadingData || !!downloadId}
                className="rounded-lg border border-violet-500/30 bg-violet-500/[0.08] px-4 py-2.5 text-sm text-violet-200 hover:bg-violet-500/[0.14] disabled:opacity-50">
                Request EMA H4 Trend History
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

          <section className="rounded-xl border border-white/[0.07] bg-[#101827] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold text-white">EMA Scalp V1</h2>
                <p className="mt-1 text-sm text-gray-400">
                  Registered multi-timeframe strategy: H4 trend confirmation and M15 EMA 9/21 crossover entries.
                </p>
              </div>
              <span className="rounded-lg border border-emerald-500/20 bg-emerald-500/[0.08] px-3 py-2 text-xs text-emerald-300">
                Registered in backtesting engine
              </span>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg bg-[#080d18] p-3">
                <p className="text-xs text-gray-500">Profit target per position</p>
                <p className="mt-1 text-sm font-semibold text-white">
                  {strategyLoading ? "Loading…" : money(strategyConfig?.settings?.profitTargetUsd)}
                </p>
              </div>
              <div className="rounded-lg bg-[#080d18] p-3">
                <p className="text-xs text-gray-500">Positions per entry signal</p>
                <p className="mt-1 text-sm font-semibold text-white">
                  {strategyLoading ? "Loading…" : strategyConfig?.settings?.positionsPerSignal ?? "—"}
                </p>
              </div>
              <div className="rounded-lg bg-[#080d18] p-3">
                <p className="text-xs text-gray-500">Lot-size preference</p>
                <p className="mt-1 text-sm font-semibold text-white">
                  {strategyLoading ? "Loading…" : strategyConfig?.settings?.lotSizeMode === "custom"
                    ? `${strategyConfig?.settings?.customLotSize ?? "—"} lots`
                    : "MT5 instrument minimum"}
                </p>
              </div>
              <div className="rounded-lg bg-[#080d18] p-3">
                <p className="text-xs text-gray-500">Strategy activation</p>
                <p className="mt-1 text-sm font-semibold text-white">
                  {strategyLoading ? "Loading…" : strategyConfig?.active ? "Activated" : "Not activated"}
                </p>
              </div>
            </div>

            <p className="mt-4 text-xs leading-5 text-gray-400">
              Backtesting does not require activation. It uses the shared Strategy-page settings
              and saved MT5 instrument specifications. The money target is checked against each
              position’s gross floating profit before commission, so net results may be lower.
              EMA Scalp has no fixed stop loss.
            </p>

            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={runEmaBacktest}
                disabled={runningBacktest || strategyLoading || !strategyConfig || loadingData || !!downloadId}
                className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50">
                {runningBacktest ? "Running Backtest…" : "Run EMA Scalp V1 Backtest"}
              </button>
              <span className="self-center text-xs text-gray-500">
                Select M15 and request both M15 and H4 history before running.
              </span>
            </div>
          </section>

          <section>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-white">Performance Overview</h2>
              <span className="text-xs text-gray-500">
                {selectedRun
                  ? `${selectedRun.symbol} · ${selectedRun.timeframe} · ${selectedRun.strategy_id} · ${new Date(selectedRun.start_timestamp * 1000).toISOString().slice(0, 10)} to ${new Date(selectedRun.end_timestamp * 1000).toISOString().slice(0, 10)}`
                  : "Select a completed run"}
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
                <span className="font-semibold text-white">{selectedRun ? `${selectedRun.symbol} · ${selectedRun.timeframe}` : "Select a completed backtest"}</span>
                <span className="text-gray-400">{replayCandles.length.toLocaleString()} candles loaded</span>
              </div>
              <ReplayChart candles={replayCandles} warmupCandles={replayWarmupCandles} h4Candles={replayH4Candles} trades={trades} openPositions={openPositions} loading={replayLoading} />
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
