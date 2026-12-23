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

    // Lightweight Charts requires strictly ascending, unique timestamps.
    // Keep the last received candle when MT5 supplies duplicate timestamps.
    const uniqueChartData = Array.from(
      new Map(chartData.map((candle) => [Number(candle.time), candle])).values()
    );

    if (uniqueChartData.length === 0) {
      series.setData([]);
      return;
    }

    series.setData(uniqueChartData);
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
      title: "MT5",
    });
  }, [marketPrice]);

  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-white/[0.06] bg-[#0c1422]">
      <div
        ref={containerRef}
        className="h-[420px] w-full"
        role="img"
        aria-label="MT5 candlestick chart"
      />
      {candles.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-500">
          Waiting for MT5 candle data...
        </div>
      )}
    </div>
  );
}
