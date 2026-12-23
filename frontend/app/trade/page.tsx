"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Sidebar from "../components/Sidebar";

const API_BASE = "http://127.0.0.1:8000";

type Account = {
  login?: number;
  name?: string;
  server?: string;
  currency?: string;
  balance?: number;
  equity?: number;
  free_margin?: number;
  margin?: number;
  profit?: number;
  daily_pnl?: number;
};

type RawPosition = {
  ticket?: number | string;
  position_ticket?: number | string;
  symbol?: string;
  type?: string | number;
  direction?: string;
  volume?: number;
  open_price?: number;
  entry_price?: number;
  current_price?: number;
  profit?: number;
  sl?: number;
  tp?: number;
};

type Snapshot = {
  account?: Account;
  positions?: RawPosition[];
  instruments?: string[];
};

type Position = {
  ticket: number;
  symbol: string;
  direction: "BUY" | "SELL";
  volume: number;
  entryPrice: number;
  currentPrice: number;
  profit: number;
  stopLoss: number;
  takeProfit: number;
};

type SnapshotResponse = {
  connected: boolean;
  received_at?: string | null;
  data?: Snapshot | null;
  message?: string;
};

type TradeResponse = {
  request_id?: string;
  status?: string;
  message?: string;
  detail?: string;
  retcode?: number;
  retcode_description?: string;
  order_ticket?: number;
  deal_ticket?: number;
  position_ticket?: number;
  price?: number;
  volume?: number;
};

function numeric(value: unknown): number {
  const result = Number(value ?? 0);
  return Number.isFinite(result) ? result : 0;
}

function formatMoney(value: number, currency = "USD") {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: /^[A-Z]{3}$/.test(currency) ? currency : "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

function formatPrice(value: number) {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 5,
  });
}

function getDirection(position: RawPosition): "BUY" | "SELL" {
  const value = String(position.direction ?? position.type ?? "").toUpperCase();
  return value === "SELL" || value === "1" ? "SELL" : "BUY";
}

function mapPositions(items: RawPosition[] = []): Position[] {
  return items
    .map((item) => ({
      ticket: numeric(item.ticket ?? item.position_ticket),
      symbol: String(item.symbol ?? "Unknown"),
      direction: getDirection(item),
      volume: numeric(item.volume),
      entryPrice: numeric(item.open_price ?? item.entry_price),
      currentPrice: numeric(item.current_price),
      profit: numeric(item.profit),
      stopLoss: numeric(item.sl),
      takeProfit: numeric(item.tp),
    }))
    .filter((item) => item.ticket > 0);
}

async function readJson<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      data?.detail || data?.message || `Request failed (${response.status})`;
    throw new Error(String(message));
  }
  return data as T;
}

type ActiveStrategyConfig = {
  strategy_id: string;
  name: string;
  active: boolean;
  settings: {
    profitTargetUsd: number;
    positionsPerSignal: number;
    lotSizeMode: "minimum" | "custom";
    customLotSize: number | null;
  };
};

export default function TradePage() {
  const [mode, setMode] = useState<"manual" | "automated">("manual");
  const [symbol, setSymbol] = useState("Volatility 25 Index");
  const [volume, setVolume] = useState("0.5");
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [automatedPreviewRunning, setAutomatedPreviewRunning] = useState(false);
  const [activeStrategy, setActiveStrategy] =
    useState<ActiveStrategyConfig | null>(null);
  const [strategyConfigLoading, setStrategyConfigLoading] = useState(true);
  const [strategyConfigError, setStrategyConfigError] = useState("");


  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [positions, setPositions] = useState<Position[]>([]);
  const [symbols, setSymbols] = useState<string[]>([]);
  const [receivedAt, setReceivedAt] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState("");
  const [loading, setLoading] = useState(true);

  const [executionMessage, setExecutionMessage] = useState("");
  const [executionStatus, setExecutionStatus] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [closingTicket, setClosingTicket] = useState<number | null>(null);

  const loadSnapshot = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE}/api/mt5/snapshot`, {
        cache: "no-store",
      });
      const result = await readJson<SnapshotResponse>(response);

      if (!result.connected || !result.data) {
        setSnapshot(null);
        setPositions([]);
        setSymbols([]);
        setReceivedAt(null);
        setConnectionError(result.message || "Waiting for MT5 data.");
        return;
      }

      const data = result.data;
      const instrumentList = Array.isArray(data.instruments)
        ? data.instruments.filter(
            (item): item is string => typeof item === "string"
          )
        : [];

      setSnapshot(data);
      setPositions(mapPositions(data.positions ?? []));
      setSymbols(instrumentList);
      setReceivedAt(result.received_at ?? null);
      setConnectionError("");

      if (instrumentList.length > 0) {
        setSymbol((current) =>
          instrumentList.includes(current) ? current : instrumentList[0]
        );
      }
    } catch (error) {
      setConnectionError(
        error instanceof Error ? error.message : "Could not reach MT5 backend."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
    const interval = window.setInterval(() => void loadSnapshot(), 2000);
    return () => window.clearInterval(interval);
  }, [loadSnapshot]);

  useEffect(() => {
    let mounted = true;

    const loadStrategyConfig = async () => {
      try {
        const response = await fetch(`${API_BASE}/api/strategies/active`, {
          cache: "no-store",
        });
        const config = await readJson<ActiveStrategyConfig>(response);

        if (mounted) {
          setActiveStrategy(config);
          setStrategyConfigError("");
        }
      } catch (error) {
        if (mounted) {
          setStrategyConfigError(
            error instanceof Error
              ? error.message
              : "Could not load the shared strategy configuration."
          );
        }
      } finally {
        if (mounted) setStrategyConfigLoading(false);
      }
    };

    void loadStrategyConfig();
    const interval = window.setInterval(() => void loadStrategyConfig(), 5000);

    return () => {
      mounted = false;
      window.clearInterval(interval);
    };
  }, []);

  const account = snapshot?.account ?? {};
  const currency = account.currency || "USD";

  const isFresh = receivedAt
    ? Date.now() - new Date(receivedAt).getTime() <= 15000
    : false;

  const connected = Boolean(snapshot && isFresh);

  async function submitTrade(action: "buy" | "sell" | "close", ticket?: number) {
    if (submitting || closingTicket !== null) return;

    if (!connected) {
      setExecutionStatus("failed");
      setExecutionMessage("MT5 connection is unavailable or the snapshot is stale. No order was sent.");
      return;
    }

    if (action === "close" && !ticket) {
      setExecutionStatus("failed");
      setExecutionMessage("A valid MT5 position ticket is required.");
      return;
    }

    const parsedVolume = Number(volume);
    const parsedSL = stopLoss.trim() === "" ? null : Number(stopLoss);
    const parsedTP = takeProfit.trim() === "" ? null : Number(takeProfit);

    if (action !== "close") {
      if (!Number.isFinite(parsedVolume) || parsedVolume <= 0) {
        setExecutionStatus("failed");
        setExecutionMessage("Enter a valid volume greater than zero.");
        return;
      }

      if (parsedSL !== null && (!Number.isFinite(parsedSL) || parsedSL <= 0)) {
        setExecutionStatus("failed");
        setExecutionMessage("Stop Loss must be a positive price, or left empty.");
        return;
      }

      if (parsedTP !== null && (!Number.isFinite(parsedTP) || parsedTP <= 0)) {
        setExecutionStatus("failed");
        setExecutionMessage("Take Profit must be a positive price, or left empty.");
        return;
      }

      if (!symbols.includes(symbol)) {
        setExecutionStatus("failed");
        setExecutionMessage("Select an instrument currently available from MT5.");
        return;
      }
    }

    setSubmitting(true);
    if (action === "close") setClosingTicket(ticket ?? null);
    setExecutionStatus("submitting");
    setExecutionMessage(
      action === "close"
        ? `Submitting close request for MT5 ticket ${ticket}...`
        : `Submitting ${action.toUpperCase()} request for ${symbol}...`
    );

    try {
      const payload =
        action === "close"
          ? { action: "close", ticket }
          : {
              action,
              symbol,
              volume: parsedVolume,
              stop_loss: parsedSL,
              take_profit: parsedTP,
            };

      const response = await fetch(`${API_BASE}/api/mt5/trade/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const queued = await readJson<TradeResponse>(response);

      if (!queued.request_id) {
        throw new Error("Backend did not return a trade request ID.");
      }

      setExecutionStatus("queued");
      setExecutionMessage(
        `Request ${queued.request_id} queued. Waiting for MT5 to process it...`
      );

      let finalResult: TradeResponse | null = null;

      for (let attempt = 0; attempt < 90; attempt++) {
        await new Promise((resolve) => window.setTimeout(resolve, 1000));

        const statusResponse = await fetch(
          `${API_BASE}/api/mt5/trade/${encodeURIComponent(queued.request_id)}`,
          { cache: "no-store" }
        );
        const status = await readJson<TradeResponse>(statusResponse);

        if (status.status === "executed" || status.status === "failed") {
          finalResult = status;
          break;
        }

        setExecutionStatus(status.status || "processing");
        setExecutionMessage(
          status.status === "processing"
            ? `MT5 is processing request ${queued.request_id}...`
            : `Request ${queued.request_id} is queued. Waiting for MT5...`
        );
      }

      if (!finalResult) {
        setExecutionStatus("timeout");
        setExecutionMessage(
          `No final result received for request ${queued.request_id}. Check MT5 Experts and backend logs before retrying. Do not submit the same order again until its status is confirmed.`
        );
        return;
      }

      if (finalResult.status === "executed") {
        setExecutionStatus("executed");
        const details = [
          finalResult.retcode_description,
          finalResult.order_ticket
            ? `Order ticket: ${finalResult.order_ticket}`
            : "",
          finalResult.deal_ticket
            ? `Deal ticket: ${finalResult.deal_ticket}`
            : "",
          finalResult.price
            ? `Price: ${formatPrice(numeric(finalResult.price))}`
            : "",
        ].filter(Boolean);

        setExecutionMessage(
          `${action === "close" ? "Close request" : `${action.toUpperCase()} order`} executed by MT5. ${details.join(" · ")}`
        );
        await loadSnapshot();
      } else {
        setExecutionStatus("failed");
        setExecutionMessage(
          `MT5 rejected or failed the request. ${finalResult.retcode_description || "Check the MT5 execution result and Experts tab."}`
        );
      }
    } catch (error) {
      setExecutionStatus("failed");
      setExecutionMessage(
        error instanceof Error ? error.message : "Trade request failed."
      );
    } finally {
      setSubmitting(false);
      setClosingTicket(null);
    }
  }

  const accountCards = [
    ["Balance", formatMoney(numeric(account.balance), currency)],
    ["Equity", formatMoney(numeric(account.equity), currency)],
    ["Free Margin", formatMoney(numeric(account.free_margin), currency)],
    ["Used Margin", formatMoney(numeric(account.margin), currency)],
    ["Today's P/L", formatMoney(numeric(account.daily_pnl ?? account.profit), currency)],
  ];

  return (
    <div className="min-h-screen bg-[#080d18] text-white">
      <Sidebar />

      <main className="min-h-screen px-6 py-8 md:ml-[250px] md:px-8">
        <div className="mx-auto max-w-7xl space-y-8">
          <header>
            <p className="text-sm text-slate-400">Trading workspace</p>
            <h1 className="mt-1 text-3xl font-semibold">Trade</h1>
            <p className="mt-2 text-sm text-slate-400">
              Manage manual trades and automated trading controls.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
              <span
                className={`rounded-full px-3 py-1 ${
                  connected
                    ? "bg-emerald-500/15 text-emerald-400"
                    : "bg-red-500/15 text-red-400"
                }`}
              >
                {connected ? "MT5 Connected" : "MT5 Disconnected / Stale"}
              </span>
              {account.server && (
                <span className="text-slate-400">
                  {account.server}
                </span>
              )}
              {account.login !== undefined && (
                <span className="text-slate-400">
                  Account: {account.login}
                </span>
              )}
              {receivedAt && (
                <span className="text-slate-500">
                  Snapshot: {new Date(receivedAt).toLocaleTimeString()}
                </span>
              )}
              <button
                type="button"
                onClick={() => void loadSnapshot()}
                className="text-blue-400 hover:text-blue-300"
              >
                Refresh
              </button>
            </div>
            {connectionError && (
              <p className="mt-3 text-sm text-amber-400">
                {connectionError}
              </p>
            )}
            {loading && (
              <p className="mt-2 text-xs text-slate-500">
                Loading account data from MT5...
              </p>
            )}
          </header>

          {/* Account Overview */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {accountCards.map(([label, value]) => (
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
                    setExecutionMessage("");
                    setExecutionStatus("");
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
                    setExecutionMessage("");
                    setExecutionStatus("");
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
                  Select a market and send a BUY or SELL order to MetaTrader.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <label className="space-y-2">
                  <span className="text-sm text-slate-300">Trading Symbol</span>
                  <select
                    value={symbol}
                    onChange={(event) => setSymbol(event.target.value)}
                    disabled={symbols.length === 0 || submitting}
                    className="w-full rounded-lg border border-slate-700 bg-[#080d18] px-4 py-3 text-white outline-none focus:border-blue-500 disabled:opacity-50"
                  >
                    {symbols.length === 0 && (
                      <option value="">Waiting for MT5 instruments...</option>
                    )}
                    {symbols.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </label>

                <label className="space-y-2">
                  <span className="text-sm text-slate-300">Volume (Lots)</span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={volume}
                    onChange={(event) => setVolume(event.target.value)}
                    disabled={submitting}
                    className="w-full rounded-lg border border-slate-700 bg-[#080d18] px-4 py-3 text-white outline-none focus:border-blue-500"
                  />
                </label>

                <label className="space-y-2">
                  <span className="text-sm text-slate-300">Stop Loss (Optional)</span>
                  <input
                    type="number"
                    value={stopLoss}
                    onChange={(event) => setStopLoss(event.target.value)}
                    placeholder="Enter stop-loss price"
                    disabled={submitting}
                    className="w-full rounded-lg border border-slate-700 bg-[#080d18] px-4 py-3 text-white outline-none focus:border-blue-500"
                  />
                </label>

                <label className="space-y-2">
                  <span className="text-sm text-slate-300">Take Profit (Optional)</span>
                  <input
                    type="number"
                    value={takeProfit}
                    onChange={(event) => setTakeProfit(event.target.value)}
                    placeholder="Enter take-profit price"
                    disabled={submitting}
                    className="w-full rounded-lg border border-slate-700 bg-[#080d18] px-4 py-3 text-white outline-none focus:border-blue-500"
                  />
                </label>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => void submitTrade("buy")}
                  disabled={!connected || symbols.length === 0 || submitting}
                  className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {submitting ? "Processing..." : "BUY"}
                </button>

                <button
                  type="button"
                  onClick={() => void submitTrade("sell")}
                  disabled={!connected || symbols.length === 0 || submitting}
                  className="rounded-lg bg-red-600 px-5 py-3 font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {submitting ? "Processing..." : "SELL"}
                </button>
              </div>

              {executionMessage && (
                <div className="mt-4 rounded-lg border border-slate-700 bg-[#080d18] p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">
                    Execution status: {executionStatus}
                  </p>
                  <p className="mt-1 text-sm text-slate-300">
                    {executionMessage}
                  </p>
                </div>
              )}

              <p className="mt-4 text-xs text-amber-400">
                Manual orders are sent to the connected MT5 account. Verify that
                the intended demo account is connected before placing an order.
              </p>
            </section>
          ) : (
            /* Automated Trading */
            <section className="rounded-xl border border-slate-800 bg-[#111827] p-6">
              <h2 className="text-xl font-semibold">Automated Trading</h2>
              <p className="mt-2 text-sm text-slate-400">
                Uses the strategy and settings saved on the Strategies page.
              </p>

              <div className="mt-5 rounded-lg border border-slate-700 bg-[#080d18] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-slate-400">Active strategy</p>
                  <span className={`rounded-full px-3 py-1 text-xs ${
                    activeStrategy?.active
                      ? "bg-emerald-500/10 text-emerald-400"
                      : "bg-slate-700 text-slate-300"
                  }`}>
                    {strategyConfigLoading
                      ? "Loading..."
                      : activeStrategy?.active
                        ? "Activated"
                        : "Not activated"}
                  </span>
                </div>

                <p className="mt-3 text-lg font-semibold">
                  {activeStrategy?.name || "No strategy configuration"}
                </p>

                {strategyConfigError ? (
                  <p className="mt-3 text-sm text-red-400">
                    Could not load strategy settings: {strategyConfigError}
                  </p>
                ) : activeStrategy ? (
                  <div className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                    <div>
                      <p className="text-slate-500">Profit target per position</p>
                      <p className="mt-1 text-white">
                        {formatMoney(activeStrategy.settings.profitTargetUsd, currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Positions per entry signal</p>
                      <p className="mt-1 text-white">
                        {activeStrategy.settings.positionsPerSignal}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Lot size</p>
                      <p className="mt-1 text-white">
                        {activeStrategy.settings.lotSizeMode === "minimum"
                          ? "Instrument minimum"
                          : `${activeStrategy.settings.customLotSize ?? "Not set"} lots`}
                      </p>
                    </div>
                  </div>
                ) : null}

                <Link
                  href="/strategies"
                  className="mt-5 inline-block text-sm text-blue-400 hover:text-blue-300"
                >
                  Manage strategy →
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
                    Preview only. Live automated execution is not enabled.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={
                    strategyConfigLoading ||
                    !activeStrategy?.active ||
                    Boolean(strategyConfigError)
                  }
                  onClick={() => setAutomatedPreviewRunning((current) => !current)}
                  className={`rounded-lg px-5 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${
                    automatedPreviewRunning
                      ? "bg-red-600 hover:bg-red-500"
                      : "bg-blue-600 hover:bg-blue-500"
                  }`}
                >
                  {automatedPreviewRunning ? "Stop Trading" : "Start Trading"}
                </button>
              </div>

              <p className="mt-4 text-xs text-amber-400">
                Starting this preview does not submit orders to MT5 or run the strategy engine.
                Live execution will remain disabled until the strategy is backtested and
                live trading is explicitly authorized.
              </p>
            </section>
          )}

          {/* Recent Open Positions - always visible */}
          <section className="rounded-xl border border-slate-800 bg-[#111827] p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold">Recent Open Positions</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Live open positions received from MetaTrader.
                </p>
              </div>

              <span className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300">
                {positions.length} positions
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="px-3 py-3 font-medium">MT5 Ticket</th>
                    <th className="px-3 py-3 font-medium">Symbol</th>
                    <th className="px-3 py-3 font-medium">Direction</th>
                    <th className="px-3 py-3 font-medium">Volume</th>
                    <th className="px-3 py-3 font-medium">Entry Price</th>
                    <th className="px-3 py-3 font-medium">Current Price</th>
                    <th className="px-3 py-3 font-medium">Floating P/L</th>
                    <th className="px-3 py-3 font-medium">Action</th>
                  </tr>
                </thead>

                <tbody>
                  {positions.map((position) => (
                    <tr
                      key={position.ticket}
                      className="border-b border-slate-800 last:border-0"
                    >
                      <td className="px-3 py-4 text-slate-300">{position.ticket}</td>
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
                      <td className="px-3 py-4">{formatPrice(position.entryPrice)}</td>
                      <td className="px-3 py-4">{formatPrice(position.currentPrice)}</td>
                      <td
                        className={`px-3 py-4 font-medium ${
                          position.profit >= 0
                            ? "text-emerald-400"
                            : "text-red-400"
                        }`}
                      >
                        {formatMoney(position.profit, currency)}
                      </td>
                      <td className="px-3 py-4">
                        <button
                          type="button"
                          onClick={() => void submitTrade("close", position.ticket)}
                          disabled={!connected || submitting || closingTicket !== null}
                          className="rounded-md border border-red-500/40 px-3 py-2 text-xs font-medium text-red-400 hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {closingTicket === position.ticket ? "Closing..." : "Close"}
                        </button>
                      </td>
                    </tr>
                  ))}

                  {positions.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-3 py-8 text-center text-slate-500">
                        {connected
                          ? "There are currently no open MT5 positions."
                          : "Waiting for a live MT5 snapshot..."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <p className="mt-4 text-xs text-slate-500">
              Position closing uses the exact MT5 ticket shown in this table.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
