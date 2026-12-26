"""Isolated candle-based backtesting execution and account simulator.

This module performs simulated fills only.
It does not connect to MT5 or the live trade command queue.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Sequence

from backend.backtesting.replay import Candle, RecordedSignal


@dataclass(frozen=True, slots=True)
class ExecutionConfig:
    starting_balance: float = 10_000.0
    volume: float = 1.0
    contract_size: float = 1.0
    point_size: float = 0.01
    slippage_points: float = 0.0
    commission_per_lot: float = 0.0
    leverage: float = 100.0
    max_open_positions: int = 2
    max_trades_per_day: int = 5
    daily_loss_limit_percent: float = 3.0
    stop_loss_distance: float | None = None
    take_profit_distance: float | None = None
    tick_size: float | None = None
    tick_value_profit: float | None = None
    tick_value_loss: float | None = None
    profit_target_money: float | None = None

    def validate(self) -> None:
        positive = {
            "starting_balance": self.starting_balance,
            "volume": self.volume,
            "contract_size": self.contract_size,
            "point_size": self.point_size,
            "leverage": self.leverage,
            "max_open_positions": self.max_open_positions,
            "max_trades_per_day": self.max_trades_per_day,
        }

        for name, value in positive.items():
            if not math.isfinite(float(value)) or value <= 0:
                raise ValueError(f"{name} must be a positive finite value.")

        nonnegative = {
            "slippage_points": self.slippage_points,
            "commission_per_lot": self.commission_per_lot,
            "daily_loss_limit_percent": self.daily_loss_limit_percent,
        }

        for name, value in nonnegative.items():
            if not math.isfinite(float(value)) or value < 0:
                raise ValueError(f"{name} cannot be negative or non-finite.")

        for name in (
            "stop_loss_distance", "take_profit_distance",
            "tick_size", "tick_value_profit", "tick_value_loss",
            "profit_target_money",
        ):
            value = getattr(self, name)
            if value is not None:
                if not math.isfinite(value) or value <= 0:
                    raise ValueError(f"{name} must be positive when configured.")


@dataclass(slots=True)
class SimulatedPosition:
    position_id: int
    side: str
    volume: float
    entry_timestamp: int
    entry_price: float
    stop_loss: float | None
    take_profit: float | None
    entry_commission: float
    margin_used: float
    reason: str = ""


@dataclass(frozen=True, slots=True)
class ClosedTrade:
    position_id: int
    side: str
    volume: float
    entry_timestamp: int
    exit_timestamp: int
    entry_price: float
    exit_price: float
    gross_profit: float
    commission: float
    net_profit: float
    exit_reason: str


@dataclass(frozen=True, slots=True)
class AccountSnapshot:
    timestamp: int
    balance: float
    equity: float
    used_margin: float
    free_margin: float
    open_positions: int
    daily_trades: int
    daily_loss_percent: float


@dataclass(frozen=True, slots=True)
class ExecutionResult:
    starting_balance: float
    ending_balance: float
    ending_equity: float
    total_gross_profit: float
    total_commission: float
    total_net_profit: float
    trades: tuple[ClosedTrade, ...]
    open_positions: tuple[SimulatedPosition, ...]
    equity_curve: tuple[AccountSnapshot, ...]
    rejected_signals: int


class ExecutionSimulator:
    """Simulate entries, exits, costs, margin and basic account risk limits."""

    def __init__(self, config: ExecutionConfig | None = None):
        self.config = config or ExecutionConfig()
        self.config.validate()

    def run(
        self,
        candles: Sequence[Candle],
        signals: Sequence[RecordedSignal],
    ) -> ExecutionResult:
        self.config.validate()

        candles = tuple(candles)
        signals = tuple(signals)

        for candle in candles:
            candle.validate()

        for previous, current in zip(candles, candles[1:]):
            if current.timestamp <= previous.timestamp:
                raise ValueError(
                    "Execution candles must have strictly increasing timestamps."
                )

        available_timestamps = {c.timestamp for c in candles}
        signal_map: dict[int, list[RecordedSignal]] = {}

        for item in signals:
            if item.status != "eligible" or item.eligible_from is None:
                continue

            if item.eligible_from not in available_timestamps:
                raise ValueError(
                    "An eligible signal does not match a candle in this replay."
                )

            signal_map.setdefault(item.eligible_from, []).append(item)

        balance = self.config.starting_balance
        positions: list[SimulatedPosition] = []
        closed: list[ClosedTrade] = []
        snapshots: list[AccountSnapshot] = []
        rejected = 0
        next_position_id = 1
        total_commission = 0.0
        current_day = None
        daily_start_equity = balance
        daily_trades = 0

        for candle in candles:
            day = candle.timestamp // 86400

            if day != current_day:
                current_day = day
                daily_start_equity = self._equity(
                    balance, positions, candle.close, candle.spread
                )
                daily_trades = 0

            spread = candle.spread * self.config.point_size
            half_spread = spread / 2.0
            slippage = self.config.slippage_points * self.config.point_size

            # Signals become eligible at this candle's open.
            for recorded in signal_map.get(candle.timestamp, []):
                side = recorded.signal.side

                if side == "CLOSE":
                    close_side = recorded.signal.close_side

                    for position in list(positions):
                        if close_side is not None and position.side != close_side:
                            continue

                        exit_price = self._market_exit_price(
                            position.side, candle.open, half_spread, slippage
                        )
                        balance, trade, commission = self._close_position(
                            position,
                            candle.timestamp,
                            exit_price,
                            "strategy_close",
                            balance,
                        )
                        total_commission += commission
                        closed.append(trade)
                        positions.remove(position)
                    continue

                if side not in ("BUY", "SELL"):
                    rejected += 1
                    continue

                equity_now = self._equity(
                    balance, positions, candle.open, candle.spread
                )
                daily_loss = self._daily_loss_percent(
                    daily_start_equity, equity_now
                )

                if len(positions) >= self.config.max_open_positions:
                    rejected += 1
                    continue

                if daily_trades >= self.config.max_trades_per_day:
                    rejected += 1
                    continue

                if (
                    self.config.daily_loss_limit_percent > 0
                    and daily_loss >= self.config.daily_loss_limit_percent
                ):
                    rejected += 1
                    continue

                entry_price = self._market_entry_price(
                    side, candle.open, half_spread, slippage
                )

                stop_loss = None
                take_profit = None

                if self.config.stop_loss_distance is not None:
                    distance = self.config.stop_loss_distance
                    stop_loss = (
                        entry_price - distance
                        if side == "BUY"
                        else entry_price + distance
                    )

                if self.config.take_profit_distance is not None:
                    distance = self.config.take_profit_distance
                    take_profit = (
                        entry_price + distance
                        if side == "BUY"
                        else entry_price - distance
                    )

                margin = (
                    abs(entry_price)
                    * self.config.volume
                    * self.config.contract_size
                    / self.config.leverage
                )

                used_margin = sum(p.margin_used for p in positions)

                if equity_now - used_margin - margin <= 0:
                    rejected += 1
                    continue

                entry_commission = (
                    self.config.commission_per_lot * self.config.volume
                )
                balance -= entry_commission
                total_commission += entry_commission

                positions.append(
                    SimulatedPosition(
                        position_id=next_position_id,
                        side=side,
                        volume=self.config.volume,
                        entry_timestamp=candle.timestamp,
                        entry_price=entry_price,
                        stop_loss=stop_loss,
                        take_profit=take_profit,
                        entry_commission=entry_commission,
                        margin_used=margin,
                        reason=recorded.signal.reason,
                    )
                )

                next_position_id += 1
                daily_trades += 1

            # Evaluate protective exits using this candle's OHLC range.
            # If both SL and TP are touched, the stop is assumed first.
            for position in list(positions):
                exit_result = self._protective_exit(
                    position,
                    candle,
                    half_spread,
                    slippage,
                )

                if exit_result is None:
                    continue

                exit_price, exit_reason = exit_result
                balance, trade, commission = self._close_position(
                    position,
                    candle.timestamp,
                    exit_price,
                    exit_reason,
                    balance,
                )
                total_commission += commission
                closed.append(trade)
                positions.remove(position)

            equity = self._equity(
                balance, positions, candle.close, candle.spread
            )
            used_margin = sum(p.margin_used for p in positions)

            snapshots.append(
                AccountSnapshot(
                    timestamp=candle.timestamp,
                    balance=balance,
                    equity=equity,
                    used_margin=used_margin,
                    free_margin=equity - used_margin,
                    open_positions=len(positions),
                    daily_trades=daily_trades,
                    daily_loss_percent=self._daily_loss_percent(
                        daily_start_equity, equity
                    ),
                )
            )

        ending_equity = (
            snapshots[-1].equity if snapshots else balance
        )
        gross = sum(t.gross_profit for t in closed)
        net = sum(t.net_profit for t in closed)

        return ExecutionResult(
            starting_balance=self.config.starting_balance,
            ending_balance=balance,
            ending_equity=ending_equity,
            total_gross_profit=gross,
            total_commission=total_commission,
            total_net_profit=net,
            trades=tuple(closed),
            open_positions=tuple(positions),
            equity_curve=tuple(snapshots),
            rejected_signals=rejected,
        )

    def _market_entry_price(
        self, side: str, price: float, half_spread: float, slippage: float
    ) -> float:
        if side == "BUY":
            return price + half_spread + slippage
        return price - half_spread - slippage

    def _market_exit_price(
        self, side: str, price: float, half_spread: float, slippage: float
    ) -> float:
        if side == "BUY":
            return price - half_spread - slippage
        return price + half_spread + slippage

    def _protective_exit(
        self,
        position: SimulatedPosition,
        candle: Candle,
        half_spread: float,
        slippage: float,
    ) -> tuple[float, str] | None:
        if position.side == "BUY":
            executable_low = candle.low - half_spread
            executable_high = candle.high - half_spread

            stop_hit = (
                position.stop_loss is not None
                and executable_low <= position.stop_loss
            )
            target_hit = (
                position.take_profit is not None
                and executable_high >= position.take_profit
            )

            money_target_price = None
            if self.config.profit_target_money is not None:
                money_target_price = self._money_target_price(position)
                target_hit = target_hit or executable_high >= money_target_price

            if stop_hit:
                return position.stop_loss - slippage, "stop_loss"
            if money_target_price is not None and executable_high >= money_target_price:
                return money_target_price - slippage, "profit_target_money"
            if target_hit:
                return position.take_profit - slippage, "take_profit"

        else:
            executable_low = candle.low + half_spread
            executable_high = candle.high + half_spread

            stop_hit = (
                position.stop_loss is not None
                and executable_high >= position.stop_loss
            )
            target_hit = (
                position.take_profit is not None
                and executable_low <= position.take_profit
            )

            money_target_price = None
            if self.config.profit_target_money is not None:
                money_target_price = self._money_target_price(position)
                target_hit = target_hit or executable_low <= money_target_price

            if stop_hit:
                return position.stop_loss + slippage, "stop_loss"
            if money_target_price is not None and executable_low <= money_target_price:
                return money_target_price + slippage, "profit_target_money"
            if target_hit:
                return position.take_profit + slippage, "take_profit"

        return None

    def _money_target_price(self, position: SimulatedPosition) -> float:
        if (
            self.config.tick_size is None
            or self.config.tick_value_profit is None
            or self.config.tick_size <= 0
            or self.config.tick_value_profit <= 0
        ):
            raise ValueError(
                "A money-based target requires valid MT5 tick_size and tick_value_profit."
            )

        price_distance = (
            self.config.profit_target_money
            / (self.config.tick_value_profit * position.volume)
            * self.config.tick_size
        )

        return (
            position.entry_price + price_distance
            if position.side == "BUY"
            else position.entry_price - price_distance
        )

    def _calculate_profit(self, signed_price_move: float, volume: float) -> float:
        if self.config.tick_size is not None and self.config.tick_value_profit is not None:
            tick_value = (
                self.config.tick_value_profit
                if signed_price_move >= 0
                else (self.config.tick_value_loss or self.config.tick_value_profit)
            )
            return (
                signed_price_move
                / self.config.tick_size
                * tick_value
                * volume
            )

        return signed_price_move * volume * self.config.contract_size

    def _close_position(
        self,
        position: SimulatedPosition,
        timestamp: int,
        exit_price: float,
        reason: str,
        balance: float,
    ) -> tuple[float, ClosedTrade, float]:
        direction = 1.0 if position.side == "BUY" else -1.0

        gross = self._calculate_profit(
            (exit_price - position.entry_price) * direction,
            position.volume,
        )

        exit_commission = (
            self.config.commission_per_lot * position.volume
        )
        total_cost = position.entry_commission + exit_commission
        net = gross - total_cost

        balance += gross - exit_commission

        trade = ClosedTrade(
            position_id=position.position_id,
            side=position.side,
            volume=position.volume,
            entry_timestamp=position.entry_timestamp,
            exit_timestamp=timestamp,
            entry_price=position.entry_price,
            exit_price=exit_price,
            gross_profit=gross,
            commission=total_cost,
            net_profit=net,
            exit_reason=reason,
        )

        return balance, trade, exit_commission

    def _equity(
        self,
        balance: float,
        positions: Sequence[SimulatedPosition],
        mark_price: float,
        spread_points: float,
    ) -> float:
        half_spread = spread_points * self.config.point_size / 2.0
        equity = balance

        for position in positions:
            mark = (
                mark_price - half_spread
                if position.side == "BUY"
                else mark_price + half_spread
            )
            direction = 1.0 if position.side == "BUY" else -1.0
            floating = self._calculate_profit(
                (mark - position.entry_price) * direction,
                position.volume,
            )
            equity += floating

        return equity

    @staticmethod
    def _daily_loss_percent(start_equity: float, current_equity: float) -> float:
        if start_equity <= 0:
            return 0.0
        return max(0.0, (start_equity - current_equity) / start_equity * 100.0)
