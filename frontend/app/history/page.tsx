"use client";

import { useEffect, useMemo, useState } from "react";
import Sidebar from "../components/Sidebar";

type Outcome = "WIN" | "LOSS" | "BREAKEVEN";
type Direction = "BUY" | "SELL";

type Deal = {
  deal_ticket: number;
  entry_type: string;
  deal_type: Direction;
  volume: number;
  price: number;
  profit: number;
  commission: number;
  fee: number;
};

type Trade = {
  trade_id: string;
  position_id: number;
  account_login: number;
  account_server: string;
  symbol: string;
  direction: Direction;
  volume: number;
  entry_price: number;
  exit_price: number;
  gross_profit: number;
  commission: number;
  swap: number;
  fee: number;
  net_profit: number;
  outcome: Outcome;
  open_time: string;
  close_time: string;
  duration_seconds: number;
  magic: number;
  comment: string;
  deals: Deal[];
};

const PAGE_SIZE = 5;

function money(value: number, signed = true) {
  const prefix = signed ? (value > 0 ? "+" : value < 0 ? "-" : "") : value < 0 ? "-" : "";
  return `${prefix}$${Math.abs(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function price(value: number) {
  return value.toFixed(3);
}

function dateTime(value: string) {
  return new Date(value).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function duration(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return `${total}s`;
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins < 60) return `${mins}m ${secs}s`;
  const hours = Math.floor(mins / 60);
  const remaining = mins % 60;
  if (hours < 24) return `${hours}h ${remaining}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

function pnlColor(value: number) {
  if (value > 0) return "text-emerald-300";
  if (value < 0) return "text-rose-300";
  return "text-slate-200";
}

function outcomeStyle(outcome: Outcome) {
  if (outcome === "WIN") return "bg-emerald-500/15 text-emerald-300";
  if (outcome === "LOSS") return "bg-rose-500/15 text-rose-300";
  return "bg-slate-700/70 text-slate-300";
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
      {children}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  valueClass = "text-white",
}: {
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 min-w-0">
      <div className="text-xs text-slate-400">{label}</div>
      <div className={`text-xl font-bold font-mono mt-1 truncate ${valueClass}`}>
        {value}
      </div>
    </div>
  );
}

export default function HistoryPage() {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [historyConnected, setHistoryConnected] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [historyReceivedAt, setHistoryReceivedAt] = useState<string | null>(null);
  const [rawDealCount, setRawDealCount] = useState(0);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [symbolFilter, setSymbolFilter] = useState("");
  const [directionFilter, setDirectionFilter] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedTrade, setSelectedTrade] = useState<Trade | null>(null);

  useEffect(() => {
    let active = true;

    async function loadTradeHistory() {
      try {
        const response = await fetch(
          "http://127.0.0.1:8000/api/mt5/history",
          { cache: "no-store" }
        );

        if (!response.ok) {
          throw new Error(`History API returned HTTP ${response.status}`);
        }

        const data: {
          connected: boolean;
          received_at: string | null;
          deal_count: number;
          count: number;
          trades: Trade[];
        } = await response.json();

        if (!active) return;

        setTrades(Array.isArray(data.trades) ? data.trades : []);
        setHistoryConnected(Boolean(data.connected));
        setHistoryReceivedAt(data.received_at ?? null);
        setRawDealCount(Number(data.deal_count) || 0);
        setHistoryError("");
        setPage(1);
        setHistoryLoading(false);
      } catch (error) {
        if (!active) return;

        setHistoryError(
          error instanceof Error ? error.message : "Could not load MT5 history."
        );
        setHistoryConnected(false);
        setHistoryLoading(false);
      }
    }

    loadTradeHistory();
    const interval = window.setInterval(loadTradeHistory, 15000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  const availableSymbols = useMemo(
    () => Array.from(new Set(trades.map((trade) => trade.symbol))),
    [trades]
  );

  const filteredTrades = useMemo(() => {
    const query = search.trim().toLowerCase();

    return trades.filter((trade) => {
      const tradeDate = trade.open_time.slice(0, 10);
      if (startDate && tradeDate < startDate) return false;
      if (endDate && tradeDate > endDate) return false;
      if (symbolFilter && trade.symbol !== symbolFilter) return false;
      if (directionFilter && trade.direction !== directionFilter) return false;
      if (outcomeFilter && trade.outcome !== outcomeFilter) return false;

      if (
        query &&
        ![
          trade.position_id.toString(),
          trade.trade_id,
          trade.symbol,
          trade.comment,
          trade.account_server,
          ...trade.deals.map((deal) => deal.deal_ticket.toString()),
        ].some((item) => item.toLowerCase().includes(query))
      ) {
        return false;
      }

      return true;
    });
  }, [trades, startDate, endDate, symbolFilter, directionFilter, outcomeFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredTrades.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visibleTrades = filteredTrades.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const summary = useMemo(() => {
    const total = filteredTrades.length;
    const wins = filteredTrades.filter((trade) => trade.outcome === "WIN").length;
    const losses = filteredTrades.filter((trade) => trade.outcome === "LOSS").length;
    const breakeven = filteredTrades.filter((trade) => trade.outcome === "BREAKEVEN").length;
    const grossProfit = filteredTrades
      .filter((trade) => trade.net_profit > 0)
      .reduce((sum, trade) => sum + trade.net_profit, 0);
    const grossLoss = Math.abs(
      filteredTrades
        .filter((trade) => trade.net_profit < 0)
        .reduce((sum, trade) => sum + trade.net_profit, 0)
    );
    const net = filteredTrades.reduce((sum, trade) => sum + trade.net_profit, 0);

    return {
      total,
      wins,
      losses,
      breakeven,
      winRate: total ? (wins / total) * 100 : 0,
      profitFactor: grossLoss ? grossProfit / grossLoss : null,
      net,
    };
  }, [filteredTrades]);

  function resetFilters() {
    setStartDate("");
    setEndDate("");
    setSymbolFilter("");
    setDirectionFilter("");
    setOutcomeFilter("");
    setSearch("");
    setPage(1);
  }

  function updateFilter<T>(setter: (value: T) => void, value: T) {
    setter(value);
    setPage(1);
  }

  return (
    <div className="min-h-screen bg-[#0a101d] text-slate-100">
      <Sidebar />
      <main className="min-w-0 p-5 sm:p-6 lg:p-8 max-w-[1600px] mx-auto lg:ml-[250px]">
        <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-6 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold tracking-tight text-white">
                MT5 Trade History
              </h1>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                historyConnected
                  ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/25"
                  : "bg-amber-500/10 text-amber-300 border-amber-500/25"
              }`}>
                {historyConnected ? "MT5 Connected" : "MT5 Disconnected"}
              </span>
            </div>
            <p className="text-sm text-slate-400 mt-1">
              Review closed trade records, realized performance, execution costs and position details.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setPage(1);
              resetFilters();
            }}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-500 transition self-start lg:self-auto"
          >
            Reset View
          </button>
        </header>

        <section className="mt-5 rounded-xl border border-slate-800 bg-[#111827] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-slate-300">
            <span>
              Data Status:{" "}
              <strong className={historyConnected ? "text-emerald-300" : "text-amber-300"}>
                {historyConnected ? "Connected" : historyLoading ? "Loading" : "Disconnected"}
              </strong>
            </span>
            <span className="text-slate-400">
              Data Source: <span className="text-slate-200">MT5 Account History</span>
            </span>
            <span className="text-slate-400">
              Raw Deals: <span className="text-slate-200 font-mono">{rawDealCount}</span>
            </span>
            <span className="text-slate-400">
              Closed Positions: <span className="text-slate-200 font-mono">{trades.length}</span>
            </span>
            {historyReceivedAt && (
              <span className="text-slate-400">
                Last Update:{" "}
                <span className="text-slate-200">
                  {new Date(historyReceivedAt).toLocaleString()}
                </span>
              </span>
            )}
          </div>
          <span className={historyConnected ? "text-emerald-300" : "text-amber-300"}>
            {historyConnected ? "Live MT5 history feed" : historyError || "Waiting for MT5 history"}
          </span>
        </section>

        <section className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <SummaryCard label="Total Closed Trades" value={summary.total.toString()} />
          <SummaryCard label="Net Realized P/L" value={money(summary.net)} valueClass={pnlColor(summary.net)} />
          <SummaryCard label="Winning Trades" value={summary.wins.toString()} valueClass="text-emerald-300" />
          <SummaryCard label="Losing Trades" value={summary.losses.toString()} valueClass="text-rose-300" />
          <SummaryCard label="Win Rate" value={`${summary.winRate.toFixed(1)}%`} />
          <SummaryCard label="Profit Factor" value={summary.profitFactor === null ? "—" : summary.profitFactor.toFixed(2)} />
        </section>

        <section className="mt-6 rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end">
            <div>
              <label className="block text-xs text-slate-400 mb-1">From Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(event) => updateFilter(setStartDate, event.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0a101d] px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">To Date</label>
              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(event) => updateFilter(setEndDate, event.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0a101d] px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Symbol</label>
              <select
                value={symbolFilter}
                onChange={(event) => updateFilter(setSymbolFilter, event.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0a101d] px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
              >
                <option value="">All Symbols</option>
                {availableSymbols.map((symbol) => <option key={symbol} value={symbol}>{symbol}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Direction</label>
              <select
                value={directionFilter}
                onChange={(event) => updateFilter(setDirectionFilter, event.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0a101d] px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
              >
                <option value="">All</option>
                <option value="BUY">BUY</option>
                <option value="SELL">SELL</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Outcome</label>
              <select
                value={outcomeFilter}
                onChange={(event) => updateFilter(setOutcomeFilter, event.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0a101d] px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
              >
                <option value="">All</option>
                <option value="WIN">Win</option>
                <option value="LOSS">Loss</option>
                <option value="BREAKEVEN">Breakeven</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Search</label>
              <input
                type="text"
                placeholder="Position ID, symbol, deal..."
                value={search}
                onChange={(event) => updateFilter(setSearch, event.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0a101d] px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="button"
              onClick={resetFilters}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-700 transition"
            >
              Reset Filters
            </button>
          </div>
        </section>

        <section className="mt-6 rounded-xl border border-slate-800 bg-[#111827] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionTitle>Closed Positions</SectionTitle>
            <span className="text-xs text-slate-400">
              {filteredTrades.length} matching records
            </span>
          </div>

          {visibleTrades.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 bg-[#0a101d] p-10 text-center space-y-1">
              <div className="text-sm font-medium text-slate-300">
                {historyLoading
                  ? "Loading MT5 trade history..."
                  : historyError
                    ? "Unable to load MT5 trade history"
                    : trades.length === 0
                      ? "No closed MT5 positions received"
                      : "No closed trades found"}
              </div>
              <div className="text-xs text-slate-400">
                {historyError || (trades.length > 0
                  ? "Try changing or resetting your filters."
                  : "The page refreshes MT5 history automatically every 15 seconds.")}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1050px] text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400 uppercase tracking-wider">
                  <tr>
                    <th className="py-3 pr-3">Position ID</th>
                    <th className="py-3 pr-3">Symbol</th>
                    <th className="py-3 pr-3">Direction</th>
                    <th className="py-3 pr-3">Volume</th>
                    <th className="py-3 pr-3">Entry Price</th>
                    <th className="py-3 pr-3">Exit Price</th>
                    <th className="py-3 pr-3 text-right">Net P/L</th>
                    <th className="py-3 pr-3">Outcome</th>
                    <th className="py-3 pr-3">Opening Time</th>
                    <th className="py-3 text-right">Closing Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {visibleTrades.map((trade) => (
                    <tr
                      key={trade.trade_id}
                      onClick={() => setSelectedTrade(trade)}
                      className="text-slate-200 hover:bg-slate-900/60 cursor-pointer transition"
                    >
                      <td className="py-3 pr-3 font-mono text-blue-300">#{trade.position_id}</td>
                      <td className="py-3 pr-3 font-medium text-white">{trade.symbol}</td>
                      <td className="py-3 pr-3">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${trade.direction === "BUY" ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"}`}>
                          {trade.direction}
                        </span>
                      </td>
                      <td className="py-3 pr-3 font-mono">{trade.volume.toFixed(2)} lot</td>
                      <td className="py-3 pr-3 font-mono">{price(trade.entry_price)}</td>
                      <td className="py-3 pr-3 font-mono">{price(trade.exit_price)}</td>
                      <td className={`py-3 pr-3 text-right font-mono font-semibold ${pnlColor(trade.net_profit)}`}>
                        {money(trade.net_profit)}
                      </td>
                      <td className="py-3 pr-3">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${outcomeStyle(trade.outcome)}`}>
                          {trade.outcome}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-slate-400 whitespace-nowrap">{dateTime(trade.open_time)}</td>
                      <td className="py-3 text-right text-slate-400 whitespace-nowrap">{dateTime(trade.close_time)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800 text-xs text-slate-400">
            <div>
              Showing <strong className="text-slate-200">{filteredTrades.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0}</strong>
              {" "}to{" "}
              <strong className="text-slate-200">{Math.min(currentPage * PAGE_SIZE, filteredTrades.length)}</strong>
              {" "}of{" "}
              <strong className="text-slate-200">{filteredTrades.length}</strong> closed trades
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                Previous
              </button>
              <span className="px-2">Page {currentPage} of {totalPages}</span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                Next
              </button>
            </div>
          </div>
        </section>
      </main>

      {selectedTrade && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
          onClick={() => setSelectedTrade(null)}
        >
          <aside
            className="w-full max-w-xl bg-[#111827] border-l border-slate-800 h-full overflow-y-auto p-5 sm:p-6 space-y-5"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-800 pb-4 gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-bold text-white">
                    Position #{selectedTrade.position_id}
                  </h2>
                  <span className={`px-2 py-0.5 rounded text-xs font-semibold ${outcomeStyle(selectedTrade.outcome)}`}>
                    {selectedTrade.outcome}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  {selectedTrade.symbol} · {selectedTrade.direction} · Account {selectedTrade.account_login} ({selectedTrade.account_server})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTrade(null)}
                className="px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-800 text-xs text-slate-300 hover:bg-slate-700"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              {[
                ["Confirmed Volume", `${selectedTrade.volume.toFixed(2)} lot`],
                ["Duration", duration(selectedTrade.duration_seconds)],
                ["Weighted Entry Price", price(selectedTrade.entry_price)],
                ["Weighted Exit Price", price(selectedTrade.exit_price)],
                ["Opened", dateTime(selectedTrade.open_time)],
                ["Closed", dateTime(selectedTrade.close_time)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-slate-800 bg-[#0a101d] p-3">
                  <div className="text-slate-400">{label}</div>
                  <div className="text-sm font-mono text-white mt-1">{value}</div>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0a101d] p-4 space-y-3 text-xs">
              <SectionTitle>P/L &amp; Cost Breakdown</SectionTitle>
              {[
                ["Gross P/L", selectedTrade.gross_profit],
                ["Commission", selectedTrade.commission],
                ["Swap", selectedTrade.swap],
                ["Fees", selectedTrade.fee],
              ].map(([label, value]) => (
                <div key={String(label)} className="flex justify-between gap-3">
                  <span className="text-slate-400">{label}</span>
                  <span className="font-mono text-slate-200">{money(Number(value), false)}</span>
                </div>
              ))}
              <div className="flex justify-between gap-3 pt-3 border-t border-slate-800 font-semibold text-sm">
                <span className="text-slate-200">Net Realized P/L</span>
                <span className={`font-mono ${pnlColor(selectedTrade.net_profit)}`}>
                  {money(selectedTrade.net_profit)}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0a101d] p-4 text-xs space-y-2">
              <SectionTitle>Trade Metadata</SectionTitle>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Magic Number</span>
                <span className="font-mono text-slate-200">{selectedTrade.magic}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Comment</span>
                <span className="text-slate-200 text-right">{selectedTrade.comment || "—"}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Trade Reference</span>
                <span className="font-mono text-slate-200">{selectedTrade.trade_id}</span>
              </div>
            </div>

            <div className="space-y-2">
              <SectionTitle>Underlying MT5 Deals ({selectedTrade.deals.length})</SectionTitle>
              <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0a101d]">
                <table className="w-full min-w-[520px] text-left text-[11px]">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="p-2">Deal</th>
                      <th className="p-2">Entry</th>
                      <th className="p-2">Direction</th>
                      <th className="p-2">Volume</th>
                      <th className="p-2">Price</th>
                      <th className="p-2 text-right">Profit</th>
                      <th className="p-2 text-right">Comm/Fee</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {selectedTrade.deals.map((deal) => (
                      <tr key={deal.deal_ticket} className="text-slate-200">
                        <td className="p-2 font-mono">#{deal.deal_ticket}</td>
                        <td className="p-2">{deal.entry_type}</td>
                        <td className="p-2">{deal.deal_type}</td>
                        <td className="p-2 font-mono">{deal.volume.toFixed(2)}</td>
                        <td className="p-2 font-mono">{price(deal.price)}</td>
                        <td className="p-2 text-right font-mono">{money(deal.profit)}</td>
                        <td className="p-2 text-right font-mono">{money(deal.commission + deal.fee, false)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
