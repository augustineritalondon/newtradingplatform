"""Universal chronological market replay and strategy interface.

Strategies receive only candles that have already closed.
Signals generated at a candle close become eligible on the next candle.
This module never submits orders to MT5 or the live trade command queue.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Iterable, Literal, Mapping, Protocol, Sequence


SignalSide = Literal["BUY", "SELL", "CLOSE"]


@dataclass(frozen=True, slots=True)
class Candle:
    timestamp: int
    open: float
    high: float
    low: float
    close: float
    spread: float = 0.0

    @classmethod
    def from_mapping(cls, value: Mapping) -> "Candle":
        """Create a validated candle from a historical storage/API record."""
        try:
            return cls(
                timestamp=int(value["timestamp"]),
                open=float(value["open"]),
                high=float(value["high"]),
                low=float(value["low"]),
                close=float(value["close"]),
                spread=float(value.get("spread", 0) or 0),
            )
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError(f"Invalid candle record: {exc}") from exc

    def validate(self) -> None:
        if self.timestamp < 0:
            raise ValueError("Candle timestamp cannot be negative.")

        values = (self.open, self.high, self.low, self.close, self.spread)
        if not all(math.isfinite(value) for value in values):
            raise ValueError("Candle values must be finite numbers.")

        if self.spread < 0:
            raise ValueError("Candle spread cannot be negative.")

        if self.high < self.low:
            raise ValueError("Candle high cannot be below its low.")

        if self.high < max(self.open, self.close):
            raise ValueError("Candle high is below its open or close.")

        if self.low > min(self.open, self.close):
            raise ValueError("Candle low is above its open or close.")


@dataclass(frozen=True, slots=True)
class StrategySignal:
    """A strategy's requested trading direction, not an executed order."""

    side: SignalSide
    reason: str = ""
    close_side: Literal["BUY", "SELL"] | None = None

    def __post_init__(self) -> None:
        if self.side not in ("BUY", "SELL", "CLOSE"):
            raise ValueError(f"Unsupported signal side: {self.side}")

        if self.close_side is not None:
            if self.side != "CLOSE" or self.close_side not in ("BUY", "SELL"):
                raise ValueError("close_side is only valid on CLOSE signals and must be BUY or SELL.")


@dataclass(frozen=True, slots=True)
class StrategyContext:
    """Read-only view of closed market data at a candle close."""

    current: Candle
    history: tuple[Candle, ...]
    index: int
    timeframes: Mapping[str, tuple[Candle, ...]] | None = None

    def candles(self, timeframe: str) -> tuple[Candle, ...]:
        if timeframe.upper() == "PRIMARY":
            return self.history
        return (self.timeframes or {}).get(timeframe.upper(), ())

    @property
    def previous(self) -> tuple[Candle, ...]:
        """All closed candles before the current candle."""
        return self.history[:-1]


class Strategy(Protocol):
    """Contract implemented by any future backtesting strategy."""

    def on_candle(
        self,
        context: StrategyContext,
    ) -> StrategySignal | Iterable[StrategySignal] | None:
        ...


@dataclass(frozen=True, slots=True)
class RecordedSignal:
    signal: StrategySignal
    generated_at: int
    eligible_from: int | None
    status: Literal["eligible", "no_next_candle"]


@dataclass(frozen=True, slots=True)
class ReplayResult:
    candles_processed: int
    first_timestamp: int | None
    last_timestamp: int | None
    signals: tuple[RecordedSignal, ...]

    @property
    def signal_count(self) -> int:
        return len(self.signals)


class ReplayEngine:
    """Runs a strategy through historical candles in chronological order."""

    def run(
        self,
        candles: Sequence[Candle | Mapping],
        strategy: Strategy,
        timeframes: Mapping[str, Sequence[Candle | Mapping]] | None = None,
        timeframe_seconds: int = 900,
        warmup_candles: Sequence[Candle | Mapping] = (),
    ) -> ReplayResult:
        validated = tuple(
            candle if isinstance(candle, Candle) else Candle.from_mapping(candle)
            for candle in candles
        )

        for candle in validated:
            candle.validate()

        for previous, current in zip(validated, validated[1:]):
            if current.timestamp <= previous.timestamp:
                raise ValueError(
                    "Historical candles must have strictly increasing timestamps."
                )

        warmup = tuple(
            candle if isinstance(candle, Candle) else Candle.from_mapping(candle)
            for candle in warmup_candles
        )
        for candle in warmup:
            candle.validate()

        for previous, current in zip(warmup, warmup[1:]):
            if current.timestamp <= previous.timestamp:
                raise ValueError(
                    "Warm-up candles must have strictly increasing timestamps."
                )

        if warmup and validated and warmup[-1].timestamp >= validated[0].timestamp:
            raise ValueError(
                "Warm-up candles must precede the selected replay period."
            )

        history: list[Candle] = list(warmup)
        recorded: list[RecordedSignal] = []

        for index, candle in enumerate(validated):
            # Append only the candle that has now closed.
            history.append(candle)

            available_timeframes = {}
            decision_close = candle.timestamp + timeframe_seconds

            for timeframe, rows in (timeframes or {}).items():
                duration = {
                    "M1": 60, "M5": 300, "M15": 900,
                    "H1": 3600, "H4": 14400,
                }.get(timeframe.upper())

                if duration is None:
                    raise ValueError(f"Unsupported timeframe: {timeframe}")

                closed_rows = []
                for row in rows:
                    item = row if isinstance(row, Candle) else Candle.from_mapping(row)
                    if item.timestamp + duration <= decision_close:
                        item.validate()
                        closed_rows.append(item)

                available_timeframes[timeframe.upper()] = tuple(closed_rows)

            context = StrategyContext(
                current=candle,
                history=tuple(history),
                index=index,
                timeframes=available_timeframes,
            )

            decision = strategy.on_candle(context)

            if decision is None:
                continue

            if isinstance(decision, StrategySignal):
                decisions = (decision,)
            else:
                try:
                    decisions = tuple(decision)
                except TypeError as exc:
                    raise TypeError(
                        "Strategy must return a signal, an iterable of signals, or None."
                    ) from exc

            next_timestamp = (
                validated[index + 1].timestamp
                if index + 1 < len(validated)
                else None
            )

            for signal in decisions:
                if not isinstance(signal, StrategySignal):
                    raise TypeError(
                        "Strategy returned an unsupported value. "
                        "Expected StrategySignal."
                    )

                recorded.append(
                    RecordedSignal(
                        signal=signal,
                        generated_at=candle.timestamp,
                        eligible_from=next_timestamp,
                        status=(
                            "eligible"
                            if next_timestamp is not None
                            else "no_next_candle"
                        ),
                    )
                )

        return ReplayResult(
            candles_processed=len(validated),
            first_timestamp=validated[0].timestamp if validated else None,
            last_timestamp=validated[-1].timestamp if validated else None,
            signals=tuple(recorded),
        )
