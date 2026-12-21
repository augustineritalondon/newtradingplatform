#!/bin/bash
set -e

echo "Starting Phase 3 — Market page"

if [ ! -f "app/components/Sidebar.tsx" ]; then
  echo "ERROR: Phase 1 Sidebar was not found."
  exit 1
fi

if [ -f "app/market/page.tsx" ] || [ -f "app/market/MarketChart.tsx" ]; then
  echo "ERROR: A Market page file already exists."
  echo "Stopping to avoid overwriting existing work."
  exit 1
fi

if ! node -e "const p=require('./package.json'); process.exit(p.dependencies?.['lightweight-charts'] ? 0 : 1)"; then
  echo "Installing the chart dependency used by the original Market page..."
  npm install lightweight-charts@^5.3.0
fi

mkdir -p app/market

cat > app/market/MarketChart.tsx <<'CHART'
"use client";

import { useEffect, useRef } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  createChart,
  LineStyle,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";

export type Candle = {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  tick_volume: number;
  spread: number;
};

type MarketChartProps = {
  candles: Candle[];
  marketPrice?: number | null;
};

export default function MarketChart({
  candles,
  marketPrice,
}: MarketChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const priceLineRef = useRef<IPriceLine | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "#0c1422" },
        textColor: "#94a3b8",
        fontFamily: "Inter, sans-serif",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(148,163,184,0.07)" },
        horzLines: { color: "rgba(148,163,184,0.10)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "rgba(148,163,184,0.5)",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#334155",
        },
        horzLine: {
          color: "rgba(148,163,184,0.5)",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#334155",
        },
      },
      rightPriceScale: {
        visible: true,
        borderColor: "rgba(148,163,184,0.2)",
        scaleMargins: { top: 0.1, bottom: 0.1 },
      },
      timeScale: {
        visible: true,
        borderColor: "rgba(148,163,184,0.2)",
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 5,
        barSpacing: 10,
        minBarSpacing: 3,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
    });

    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#22c55e",
      downColor: "#f43f5e",
      borderUpColor: "#22c55e",
      borderDownColor: "#f43f5e",
      wickUpColor: "#22c55e",
      wickDownColor: "#f43f5e",
      borderVisible: false,
      priceLineVisible: false,
      lastValueVisible: true,
    });

    chartRef.current = chart;
    candleSeriesRef.current = series;

    return () => {
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      priceLineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const series = candleSeriesRef.current;
    const chart = chartRef.current;

    if (!series || !chart) return;

    const chartData = candles
      .map((candle) => {
        const timestamp = new Date(candle.timestamp).getTime();
        if (!Number.isFinite(timestamp)) return null;

        return {
          time: Math.floor(timestamp / 1000) as UTCTimestamp,
          open: candle.open,
          high: candle.high,
          low: candle.low,
          close: candle.close,
        };
      })
      .filter((candle): candle is NonNullable<typeof candle> => candle !== null)
      .sort((a, b) => Number(a.time) - Number(b.time));

    if (chartData.length === 0) {
      series.setData([]);
      return;
    }

    series.setData(chartData);
    chart.timeScale().fitContent();
  }, [candles]);

  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series) return;

    if (priceLineRef.current) {
      series.removePriceLine(priceLineRef.current);
      priceLineRef.current = null;
    }

    if (
      marketPrice === null ||
      marketPrice === undefined ||
      !Number.isFinite(marketPrice) ||
      marketPrice <= 0
    ) {
      return;
    }

    priceLineRef.current = series.createPriceLine({
      price: marketPrice,
      color: "#38bdf8",
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: "SAMPLE",
    });
  }, [marketPrice]);

  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-white/[0.06] bg-[#0c1422]">
      <div
        ref={containerRef}
        className="h-[420px] w-full"
        role="img"
        aria-label="Sample synthetic index candlestick chart"
      />
      {candles.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-500">
          No sample candles available.
        </div>
      )}
    </div>
  );
}
CHART

cat > app/market/page.tsx <<'PAGE'
"use client";

import { useMemo, useState } from "react";
import Sidebar from "../components/Sidebar";
import MarketChart, { type Candle } from "./MarketChart";

const TIMEFRAMES = ["M1", "M5", "M15", "H1", "H4"];

const INSTRUMENTS = [
  { name: "Volatility 10 Index", category: "Volatility", base: 1245.321 },
  { name: "Volatility 25 Index", category: "Volatility", base: 3092.452 },
  { name: "Volatility 50 Index", category: "Volatility", base: 5124.672 },
  { name: "Volatility 75 Index", category: "Volatility", base: 6842.125 },
  { name: "Volatility 100 Index", category: "Volatility", base: 8921.45 },
  { name: "Boom 500 Index", category: "Boom", base: 4500.25 },
  { name: "Crash 500 Index", category: "Crash", base: 5500.75 },
  { name: "Jump 50 Index", category: "Jump", base: 3250.5 },
  { name: "Step Index", category: "Step", base: 750.25 },
  { name: "Range Break 100 Index", category: "Range", base: 2100.5 },
];

const TIMEFRAME_MINUTES: Record<string, number> = {
  M1: 1,
  M5: 5,
  M15: 15,
  H1: 60,
  H4: 240,
};

function makeCandles(
  symbol: string,
  timeframe: string,
  base: number,
): Candle[] {
  const symbolSeed = symbol.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const interval = TIMEFRAME_MINUTES[timeframe] ?? 15;
  const now = Date.now();
  const candles: Candle[] = [];
  let previousClose = base - 4;

  for (let index = 79; index >= 0; index--) {
    const wave = Math.sin((index + symbolSeed) * 0.42) * base * 0.0007;
    const movement = Math.cos((index + symbolSeed) * 0.81) * base * 0.00025;
    const open = previousClose;
    const close = open + wave * 0.16 + movement;
    const high = Math.max(open, close) + Math.abs(wave) * 0.18 + base * 0.00008;
    const low = Math.min(open, close) - Math.abs(movement) * 0.2 - base * 0.00008;
    const timestamp = new Date(
      now - index * interval * 60 * 1000,
    ).toISOString();

    candles.push({
      timestamp,
      open,
      high,
      low,
      close,
      tick_volume: 100 + ((index * 17 + symbolSeed) % 900),
      spread: 10 + (index % 15),
    });

    previousClose = close;
  }

  return candles;
}

function formatPrice(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }

  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  });
}

export default function MarketPage() {
  const [selected, setSelected] = useState<string[]>(["Volatility 25 Index"]);
  const [activeInstrument, setActiveInstrument] = useState("Volatility 25 Index");
  const [timeframe, setTimeframe] = useState("M15");
  const [lastUpdated, setLastUpdated] = useState(() => new Date().toLocaleTimeString());

  const activeName = selected.includes(activeInstrument)
    ? activeInstrument
    : selected[0] ?? "No instrument selected";

  const instrument = INSTRUMENTS.find((item) => item.name === activeName);

  const activeCandles = useMemo(() => {
    if (!instrument) return [];
    return makeCandles(instrument.name, timeframe, instrument.base);
  }, [instrument, timeframe]);

  const latestCandle = activeCandles[activeCandles.length - 1];
  const marketPrice = latestCandle?.close ?? null;

  const tick = useMemo(() => {
    if (!instrument || marketPrice === null) return null;
    const spread = instrument.base * 0.00012;
    return {
      bid: marketPrice - spread / 2,
      ask: marketPrice + spread / 2,
    };
  }, [instrument, marketPrice]);

  function toggleInstrument(name: string) {
    setSelected((current) => {
      if (current.includes(name)) {
        const next = current.filter((item) => item !== name);
        if (activeInstrument === name && next.length > 0) {
          setActiveInstrument(next[0]);
        }
        return next;
      }

      if (current.length === 0) setActiveInstrument(name);
      return [...current, name];
    });
  }

  function refreshSample() {
    setLastUpdated(new Date().toLocaleTimeString());
  }

  return (
    <main className="min-h-screen bg-[#090e19] text-slate-100">
      <Sidebar />

      <section className="lg:ml-[250px]">
        <header className="sticky top-0 z-10 flex h-[76px] items-center justify-between border-b border-white/[0.07] bg-[#090e19]/95 px-5 backdrop-blur-xl md:px-8">
          <div>
            <p className="text-xs text-slate-500">Workspace / Market</p>
            <h1 className="mt-1 text-lg font-semibold">Market</h1>
          </div>
          <div className="rounded-lg border border-amber-400/20 bg-amber-400/[0.07] px-3 py-2 text-[10px] font-semibold tracking-wide text-amber-400">
            DEMO MODE
          </div>
        </header>

        <div className="space-y-7 p-5 md:p-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">Market Watch</h2>
              <p className="mt-1 text-sm text-slate-500">
                Monitor synthetic indices using illustrative local market data.
              </p>
            </div>

            <div className="flex items-end gap-4">
              <div className="text-right">
                <p className="text-xs text-slate-500">Last updated</p>
                <p className="mt-1 text-xs text-slate-300">{lastUpdated}</p>
              </div>
              <button
                type="button"
                onClick={refreshSample}
                className="rounded-lg border border-blue-400/30 bg-blue-500/10 px-3 py-2 text-xs font-semibold text-blue-300 transition hover:bg-blue-500/20"
              >
                Refresh Sample
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-blue-400/20 bg-blue-500/[0.07] p-3 text-xs text-blue-200">
            Preview mode: instrument prices and candles are generated locally.
            No live MT5 feed or backend connection is active.
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#111a29] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold">Available Instruments</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Select the synthetic indices you want to monitor.
                </p>
              </div>
              <span className="rounded-md bg-blue-500/10 px-3 py-1.5 text-xs text-blue-400">
                {selected.length} selected
              </span>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {INSTRUMENTS.map((item) => {
                const isSelected = selected.includes(item.name);

                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => toggleInstrument(item.name)}
                    className={`rounded-lg border p-4 text-left transition ${
                      isSelected
                        ? "border-blue-400/40 bg-blue-500/[0.08]"
                        : "border-white/[0.07] bg-[#0c1422] hover:border-white/20"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-400">
                        {item.category.toUpperCase()}
                      </span>
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded border text-xs ${
                          isSelected
                            ? "border-blue-400 bg-blue-500 text-white"
                            : "border-slate-600 text-transparent"
                        }`}
                      >
                        ✓
                      </span>
                    </div>

                    <p className="mt-4 text-sm font-medium">{item.name}</p>
                    <p className="mt-1 text-xs text-slate-500">{item.category} market</p>
                    <p
                      className={`mt-4 text-[10px] font-medium ${
                        isSelected ? "text-blue-400" : "text-slate-500"
                      }`}
                    >
                      {isSelected ? "SELECTED FOR MONITORING" : "NOT SELECTED"}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 rounded-lg border border-white/[0.06] bg-[#0c1422] p-4">
              <p className="text-xs font-medium text-slate-300">Selected instruments</p>
              {selected.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {selected.map((name) => (
                    <span
                      key={name}
                      className="rounded-md border border-blue-400/20 bg-blue-500/10 px-3 py-2 text-xs text-blue-300"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  No instruments selected. Choose an instrument above.
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-5 xl:grid-cols-[1.7fr_1fr]">
            <div className="rounded-xl border border-white/[0.07] bg-[#111a29] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold">Price Chart</h3>
                  <p className="mt-1 text-xs text-slate-500">{activeName}</p>
                </div>

                <select
                  value={timeframe}
                  onChange={(event) => setTimeframe(event.target.value)}
                  className="rounded-lg border border-white/[0.1] bg-[#0c1422] px-3 py-2 text-xs text-slate-300 outline-none"
                >
                  {TIMEFRAMES.map((period) => (
                    <option key={period} value={period}>{period}</option>
                  ))}
                </select>
              </div>

              <div className="mt-5">
                <MarketChart
                  key={`${activeName}:${timeframe}`}
                  candles={activeCandles}
                  marketPrice={marketPrice}
                />
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Timeframe: <strong className="text-slate-300">{timeframe}</strong>
                </span>
                <span>{activeCandles.length} candles loaded</span>
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-[#111a29] p-5">
              <h3 className="font-semibold">Instrument Details</h3>
              <p className="mt-1 text-xs text-slate-500">
                Local sample market information
              </p>

              <div className="mt-5 space-y-4">
                <div className="border-b border-white/[0.06] pb-3">
                  <p className="text-xs text-slate-500">Active instrument</p>
                  <p className="mt-1 text-sm font-medium">{activeName}</p>
                </div>

                <div className="border-b border-white/[0.06] pb-3">
                  <p className="text-xs text-slate-500">Selected instruments</p>
                  <p className="mt-1 text-sm font-medium">{selected.length}</p>
                </div>

                <div className="border-b border-white/[0.06] pb-3">
                  <p className="text-xs text-slate-500">Market price</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {formatPrice(marketPrice)}
                  </p>
                  <p className="mt-1 text-[10px] text-slate-500">Latest sample candle close</p>
                </div>

                <div className="border-b border-white/[0.06] pb-3">
                  <p className="text-xs text-slate-500">Bid / Ask</p>
                  <p className="mt-1 text-sm font-medium tabular-nums">
                    {tick
                      ? `${formatPrice(tick.bid)} / ${formatPrice(tick.ask)}`
                      : "Unavailable"}
                  </p>
                </div>

                <div className="border-b border-white/[0.06] pb-3">
                  <p className="text-xs text-slate-500">Market connection</p>
                  <p className="mt-1 text-sm text-blue-300">Local sample data</p>
                </div>

                <div>
                  <p className="text-xs text-slate-500">Trading status</p>
                  <p className="mt-1 text-sm text-slate-400">
                    Monitoring only — no orders placed from this page
                  </p>
                </div>
              </div>
            </div>
          </div>

          <footer className="border-t border-white/[0.07] pt-5 text-[11px] text-slate-600">
            Deriv Trading Platform · Local market preview
          </footer>
        </div>
      </section>
    </main>
  );
}
PAGE

echo ""
echo "Phase 3 Market page created successfully."
echo "Created:"
echo "  app/market/page.tsx"
echo "  app/market/MarketChart.tsx"
echo "Overview and Trade files were not modified."
