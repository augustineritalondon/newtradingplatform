"""EMA Scalp V1 backtesting strategy."""

from dataclasses import dataclass
from .replay import StrategyContext, StrategySignal


def _ema(values, period):
    if len(values) < period:
        return []
    alpha = 2.0 / (period + 1.0)
    result = [sum(values[:period]) / period]
    for value in values[period:]:
        result.append(alpha * value + (1.0 - alpha) * result[-1])
    return result


@dataclass
class EmaScalpV1Strategy:
    profit_target: float = 5.0
    positions_per_signal: int = 1

    def __post_init__(self):
        if self.profit_target <= 0:
            raise ValueError("Profit target must be positive.")
        if not 1 <= self.positions_per_signal <= 20:
            raise ValueError("Positions per signal must be between 1 and 20.")
        self.active_direction = None

    def on_candle(self, context: StrategyContext):
        m15 = context.history
        h4 = context.candles("H4")

        if len(m15) < 22 or len(h4) < 21:
            return None

        fast_m15 = _ema([c.close for c in m15], 9)
        slow_m15 = _ema([c.close for c in m15], 21)
        fast_h4 = _ema([c.close for c in h4], 9)
        slow_h4 = _ema([c.close for c in h4], 21)

        if min(len(fast_m15), len(slow_m15)) < 2:
            return None
        if not fast_h4 or not slow_h4:
            return None

        bullish_cross = fast_m15[-2] <= slow_m15[-2] and fast_m15[-1] > slow_m15[-1]
        bearish_cross = fast_m15[-2] >= slow_m15[-2] and fast_m15[-1] < slow_m15[-1]

        bullish_trend = fast_h4[-1] > slow_h4[-1]
        bearish_trend = fast_h4[-1] < slow_h4[-1]

        if bullish_cross and self.active_direction == "SELL":
            self.active_direction = None
            return StrategySignal("CLOSE", "M15 bullish cross against SELL positions")

        if bearish_cross and self.active_direction == "BUY":
            self.active_direction = None
            return StrategySignal("CLOSE", "M15 bearish cross against BUY positions")

        if bullish_cross and bullish_trend and self.active_direction is None:
            self.active_direction = "BUY"
            return tuple(
                StrategySignal("BUY", f"EMA Scalp V1 BUY position {i + 1}")
                for i in range(self.positions_per_signal)
            )

        if bearish_cross and bearish_trend and self.active_direction is None:
            self.active_direction = "SELL"
            return tuple(
                StrategySignal("SELL", f"EMA Scalp V1 SELL position {i + 1}")
                for i in range(self.positions_per_signal)
            )

        return None
