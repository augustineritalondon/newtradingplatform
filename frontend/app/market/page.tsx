"use client";

import { useMemo, useState, useEffect } from "react";
import Sidebar from "../components/Sidebar";
import MarketChart, { type Candle } from "./MarketChart";

const TIMEFRAMES = ["M1", "M5", "M15", "H1", "H4"];

const MT5_API = "http://127.0.0.1:8000";
const ENABLED_INSTRUMENTS_KEY = "rita-enabled-mt5-instruments";

function getInstrumentCategory(name: string) {
  if (name.startsWith("Volatility")) return "Volatility";
  if (name.startsWith("Boom")) return "Boom";
  if (name.startsWith("Crash")) return "Crash";
  if (name.startsWith("Jump")) return "Jump";
  if (name.startsWith("Step")) return "Step";
  if (name.startsWith("Range")) return "Range";
  if (name.startsWith("AUD") || name.startsWith("EUR") ||
      name.startsWith("GBP") || name.startsWith("USD") ||
      name.startsWith("CAD") || name.startsWith("CHF") ||
      name.startsWith("NZD") || name.startsWith("JPY")) return "Forex";
  return "Market";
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
  const [activeInstrument, setActiveInstrument] = useState("Volatility 25 Index");
  const [instrumentDropdownOpen, setInstrumentDropdownOpen] = useState(false);
  const [timeframe, setTimeframe] = useState("M15");
  const [lastUpdated, setLastUpdated] = useState("—");
  const [hasMounted, setHasMounted] = useState(false);
  const [enabledInstruments, setEnabledInstruments] = useState<string[]>([]);
  const [activeCandles, setActiveCandles] = useState<Candle[]>([]);
  const [marketStatus, setMarketStatus] = useState("Connecting to MT5...");
  const [refreshCounter, setRefreshCounter] = useState(0);

  const activeName = activeInstrument;
  const instrument = activeInstrument
    ? { name: activeInstrument, category: getInstrumentCategory(activeInstrument) }
    : null;

  useEffect(() => {
    setHasMounted(true);
    setLastUpdated(new Date().toLocaleTimeString());
  }, []);

  // Load enabled instruments saved by the Settings page.
  useEffect(() => {
    if (!hasMounted) return;

    let cancelled = false;

    async function loadEnabledInstruments() {
      try {
        const response = await fetch(`${MT5_API}/api/mt5/instruments`, {
          cache: "no-store",
        });
        if (!response.ok) throw new Error(`MT5 API returned HTTP ${response.status}`);

        const result: { connected: boolean; instruments: string[] } =
          await response.json();

        if (!result.connected || !Array.isArray(result.instruments)) {
          throw new Error("MT5 instrument catalogue is unavailable.");
        }

        const catalogue = result.instruments
          .filter((item): item is string => typeof item === "string")
          .sort((a, b) => a.localeCompare(b));

        const saved = window.localStorage.getItem(ENABLED_INSTRUMENTS_KEY);
        let enabled = catalogue;

        if (saved !== null) {
          try {
            const parsed: unknown = JSON.parse(saved);
            if (Array.isArray(parsed)) {
              const allowed = new Set(catalogue);
              enabled = parsed.filter(
                (item): item is string =>
                  typeof item === "string" && allowed.has(item)
              );
            }
          } catch {
            enabled = catalogue;
          }
        }

        if (cancelled) return;

        setEnabledInstruments(enabled);

        const requestedSymbol = new URLSearchParams(window.location.search)
          .get("symbol");

        if (requestedSymbol && enabled.includes(requestedSymbol)) {
          setActiveInstrument(requestedSymbol);
        } else if (!enabled.includes(activeInstrument) && enabled.length > 0) {
          setActiveInstrument(enabled[0]);
        } else if (enabled.length === 0) {
          setActiveInstrument("");
        }
      } catch (error) {
        if (!cancelled) {
          setMarketStatus(
            error instanceof Error ? error.message : "Unable to load MT5 instruments"
          );
        }
      }
    }

    void loadEnabledInstruments();
    return () => { cancelled = true; };
  }, [hasMounted]);

  // Request real candles from MT5 through the local backend.
  useEffect(() => {
    if (!hasMounted || !activeInstrument || !enabledInstruments.includes(activeInstrument)) {
      setActiveCandles([]);
      return;
    }

    let cancelled = false;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;

    async function loadCandles() {
      setMarketStatus("Requesting live MT5 candles...");

      try {
        const requestResponse = await fetch(`${MT5_API}/api/mt5/candles/request`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            symbol: activeInstrument,
            timeframe,
            count: 200,
          }),
        });

        if (!requestResponse.ok) {
          const detail = await requestResponse.json().catch(() => ({}));
          throw new Error(detail.detail || `Candle request failed: HTTP ${requestResponse.status}`);
        }

        const requestResult: { request_id: string } = await requestResponse.json();

        for (let attempt = 0; attempt < 30; attempt++) {
          if (cancelled) return;

          const resultResponse = await fetch(
            `${MT5_API}/api/mt5/candles/${encodeURIComponent(requestResult.request_id)}`,
            { cache: "no-store" }
          );

          if (!resultResponse.ok) {
            throw new Error(`Unable to retrieve candle status: HTTP ${resultResponse.status}`);
          }

          const result: {
            status: string;
            candles?: Candle[];
            error?: string | null;
          } = await resultResponse.json();

          if (result.status === "complete") {
            if (cancelled) return;
            setActiveCandles(result.candles ?? []);
            setLastUpdated(new Date().toLocaleTimeString());
            setMarketStatus(
              `${result.candles?.length ?? 0} MT5 candles received`
            );
            return;
          }

          if (result.status === "error") {
            throw new Error(result.error || "MT5 could not retrieve these candles.");
          }

          await new Promise((resolve) => {
            pollTimer = setTimeout(resolve, 1000);
          });
        }

        throw new Error("MT5 candle request timed out. Check that the EA is running.");
      } catch (error) {
        if (!cancelled) {
          setMarketStatus(
            error instanceof Error ? error.message : "Unable to retrieve MT5 candles"
          );
        }
      }
    }

    void loadCandles();

    return () => {
      cancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [hasMounted, activeInstrument, timeframe, enabledInstruments, refreshCounter]);

  // Refresh the chart periodically while this page is open.
  useEffect(() => {
    if (!hasMounted || !activeInstrument) return;

    const timer = setInterval(() => {
      setRefreshCounter((current) => current + 1);
    }, 15000);

    return () => clearInterval(timer);
  }, [hasMounted, activeInstrument, timeframe]);

  const latestCandle = activeCandles[activeCandles.length - 1];
  const marketPrice = latestCandle?.close ?? null;
  const tick: { bid: number; ask: number } | null = null;

  function refreshSample() {
    setRefreshCounter((current) => current + 1);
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
            MT5 LIVE DATA
          </div>
        </header>

        <div className="space-y-7 p-5 md:p-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">Market Watch</h2>
              <p className="mt-1 text-sm text-slate-500">
                Monitor instruments and live price candles received from MetaTrader 5.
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
                Refresh MT5 Data
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-blue-400/20 bg-blue-500/[0.07] p-3 text-xs text-blue-200">
            {marketStatus}
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#111a29] p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="font-semibold">Active Instrument</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Select the instrument you want to monitor.
                </p>
              </div>

              <span className="rounded-md border border-blue-400/20 bg-blue-500/10 px-3 py-1.5 text-xs text-blue-400">
                {instrument?.category ?? "Market"}
              </span>
            </div>

            <div className="mt-4">
              <div className="relative">
                <label
                  id="market-instrument-label"
                  className="mb-2 block text-xs font-medium text-slate-400"
                >
                  Available Instruments
                </label>

                <button
                  type="button"
                  aria-labelledby="market-instrument-label"
                  aria-haspopup="listbox"
                  aria-expanded={instrumentDropdownOpen}
                  onClick={() => setInstrumentDropdownOpen((open) => !open)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border border-white/[0.1] bg-[#0c1422] px-4 py-3 text-left text-sm text-slate-100 outline-none transition hover:border-blue-400/40 focus:border-blue-400/50 focus:ring-2 focus:ring-blue-400/10"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {activeInstrument}
                    </span>
                    <span className="mt-1 block text-xs text-slate-500">
                      {instrument?.category ?? "Market"}
                    </span>
                  </span>

                  <svg
                    className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                      instrumentDropdownOpen ? "rotate-180" : ""
                    }`}
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    aria-hidden="true"
                  >
                    <path
                      d="m5 7.5 5 5 5-5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                {instrumentDropdownOpen && (
                  <div
                    role="listbox"
                    aria-label="Available instruments"
                    className="absolute left-0 right-0 z-30 mt-2 max-h-72 overflow-y-auto rounded-lg border border-white/10 bg-[#111a29] p-2 shadow-2xl shadow-black/40"
                  >
                    {enabledInstruments.length === 0 && (
                      <p className="px-3 py-4 text-sm text-slate-500">
                        No instruments enabled. Choose instruments in Settings.
                      </p>
                    )}
                    {enabledInstruments.map((name) => {
                      const item = { name, category: getInstrumentCategory(name) };
                      const isActive = item.name === activeInstrument;

                      return (
                        <button
                          key={item.name}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onClick={() => {
                            setActiveInstrument(item.name);

                            const url = new URL(window.location.href);
                            url.searchParams.set("symbol", item.name);
                            window.history.replaceState({}, "", url.toString());

                            setInstrumentDropdownOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-3 rounded-md px-3 py-3 text-left text-sm transition ${
                            isActive
                              ? "bg-blue-500/15 text-blue-300"
                              : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                          }`}
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-medium">
                              {item.name}
                            </span>
                            <span className="mt-1 block text-xs text-slate-500">
                              {item.category ?? "Market"}
                            </span>
                          </span>

                          {isActive && (
                            <span className="shrink-0 text-xs text-blue-400">
                              Selected
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <p className="mt-2 text-xs text-slate-500">
                {enabledInstruments.length} enabled instruments · Currently viewing{" "}
                <span className="font-medium text-blue-300">
                  {activeName || "No instrument selected"}
                </span>
              </p>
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
                Live MT5 instrument information
              </p>

              <div className="mt-5 space-y-4">
                <div className="border-b border-white/[0.06] pb-3">
                  <p className="text-xs text-slate-500">Active instrument</p>
                  <p className="mt-1 text-sm font-medium">{activeName}</p>
                </div>

                <div className="border-b border-white/[0.06] pb-3">
                  <p className="text-xs text-slate-500">Instrument category</p>
                  <p className="mt-1 text-sm font-medium">
                    {instrument?.category ?? "Unavailable"}
                  </p>
                </div>

                <div className="border-b border-white/[0.06] pb-3">
                  <p className="text-xs text-slate-500">Market price</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {formatPrice(marketPrice)}
                  </p>
                  <p className="mt-1 text-[10px] text-slate-500">Latest MT5 candle close</p>
                </div>

                <div className="border-b border-white/[0.06] pb-3">
                  <p className="text-xs text-slate-500">Bid / Ask</p>
                  <p className="mt-1 text-sm font-medium tabular-nums">
                    {"Unavailable"}
                  </p>
                </div>

                <div className="border-b border-white/[0.06] pb-3">
                  <p className="text-xs text-slate-500">Market connection</p>
                  <p className="mt-1 text-sm text-blue-300">MT5 data feed</p>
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
            Deriv Trading Platform · MT5 market data
          </footer>
        </div>
      </section>
    </main>
  );
}
