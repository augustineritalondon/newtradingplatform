"""Performance metrics for historical backtesting results."""

from __future__ import annotations

import math
from dataclasses import dataclass

from backend.backtesting.execution import ExecutionResult


@dataclass(frozen=True, slots=True)
class PerformanceReport:
    starting_balance: float
    ending_balance: float
    ending_equity: float
    realised_net_profit: float
    account_equity_change: float
    account_return_percent: float
    gross_profit: float
    gross_loss: float
    total_commission: float
    net_profit: float
    total_trades: int
    winning_trades: int
    losing_trades: int
    breakeven_trades: int
    win_rate_percent: float
    average_win: float
    average_loss: float
    expected_payoff: float
    profit_factor: float | None
    max_drawdown: float
    max_drawdown_percent: float
    recovery_factor: float | None
    open_positions: int
    rejected_signals: int
    equity_curve: tuple


class PerformanceAnalyzer:
    """Analyse execution results without executing or submitting trades."""

    def analyze(self, result: ExecutionResult) -> PerformanceReport:
        self._validate_result(result)

        trades = tuple(result.trades)
        wins = tuple(t for t in trades if t.net_profit > 0)
        losses = tuple(t for t in trades if t.net_profit < 0)
        breakeven = tuple(t for t in trades if t.net_profit == 0)

        gross_profit = sum(max(0.0, t.gross_profit) for t in trades)
        gross_loss = sum(min(0.0, t.gross_profit) for t in trades)
        net_wins = sum(t.net_profit for t in wins)
        net_losses = sum(t.net_profit for t in losses)

        profit_factor = net_wins / abs(net_losses) if net_losses < 0 else None

        max_drawdown, max_drawdown_percent = self._drawdown(
            result.starting_balance, result.equity_curve
        )

        recovery_factor = (
            result.total_net_profit / max_drawdown
            if max_drawdown > 0 else None
        )

        equity_change = result.ending_equity - result.starting_balance

        return PerformanceReport(
            starting_balance=result.starting_balance,
            ending_balance=result.ending_balance,
            ending_equity=result.ending_equity,
            realised_net_profit=result.total_net_profit,
            account_equity_change=equity_change,
            account_return_percent=equity_change / result.starting_balance * 100.0,
            gross_profit=gross_profit,
            gross_loss=gross_loss,
            total_commission=result.total_commission,
            net_profit=result.total_net_profit,
            total_trades=len(trades),
            winning_trades=len(wins),
            losing_trades=len(losses),
            breakeven_trades=len(breakeven),
            win_rate_percent=len(wins) / len(trades) * 100.0 if trades else 0.0,
            average_win=net_wins / len(wins) if wins else 0.0,
            average_loss=net_losses / len(losses) if losses else 0.0,
            expected_payoff=result.total_net_profit / len(trades) if trades else 0.0,
            profit_factor=profit_factor,
            max_drawdown=max_drawdown,
            max_drawdown_percent=max_drawdown_percent,
            recovery_factor=recovery_factor,
            open_positions=len(result.open_positions),
            rejected_signals=result.rejected_signals,
            equity_curve=tuple(result.equity_curve),
        )

    @staticmethod
    def _drawdown(starting_balance: float, equity_curve: tuple):
        peak = starting_balance
        max_amount = 0.0
        max_percent = 0.0

        for snapshot in equity_curve:
            equity = float(snapshot.equity)
            peak = max(peak, equity)

            if peak <= 0:
                continue

            amount = peak - equity
            percent = amount / peak * 100.0

            if amount > max_amount:
                max_amount = amount
                max_percent = percent

        return max_amount, max_percent

    @staticmethod
    def _validate_result(result: ExecutionResult) -> None:
        if not isinstance(result, ExecutionResult):
            raise TypeError("PerformanceAnalyzer requires an ExecutionResult.")

        for field in (
            "starting_balance", "ending_balance", "ending_equity",
            "total_gross_profit", "total_commission", "total_net_profit",
        ):
            if not math.isfinite(float(getattr(result, field))):
                raise ValueError(f"Execution result {field} must be finite.")

        if result.starting_balance <= 0:
            raise ValueError("Starting balance must be positive.")

        if result.total_commission < 0:
            raise ValueError("Total commission cannot be negative.")

        previous_timestamp = None

        for snapshot in result.equity_curve:
            if not math.isfinite(float(snapshot.equity)):
                raise ValueError("Equity curve values must be finite.")

            if previous_timestamp is not None and snapshot.timestamp <= previous_timestamp:
                raise ValueError("Equity curve timestamps must be strictly increasing.")

            previous_timestamp = snapshot.timestamp

        for trade in result.trades:
            for field in ("gross_profit", "commission", "net_profit"):
                if not math.isfinite(float(getattr(trade, field))):
                    raise ValueError(f"Trade {field} must be finite.")

            if trade.commission < 0:
                raise ValueError("Trade commission cannot be negative.")
