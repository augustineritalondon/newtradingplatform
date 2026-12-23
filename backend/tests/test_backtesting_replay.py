import unittest

from backend.backtesting.replay import (
    Candle,
    ReplayEngine,
    StrategySignal,
)


def sample_candles():
    return [
        Candle(100, 10, 12, 9, 11, 2),
        Candle(160, 11, 13, 10, 12, 2),
        Candle(220, 12, 14, 11, 13, 2),
        Candle(280, 13, 15, 12, 14, 2),
    ]


class BuyOnFirstClose:
    def on_candle(self, context):
        if context.index == 0:
            return StrategySignal("BUY", "First candle closed.")
        return None


class HistoryAwareStrategy:
    def __init__(self):
        self.observed = []

    def on_candle(self, context):
        self.observed.append(
            (
                context.current.timestamp,
                tuple(c.timestamp for c in context.history),
                tuple(c.timestamp for c in context.previous),
            )
        )
        return None


class MultipleSignalStrategy:
    def on_candle(self, context):
        if context.index == 1:
            return [
                StrategySignal("BUY", "First decision."),
                StrategySignal("CLOSE", "Second decision."),
            ]
        return None


class ReplayEngineTests(unittest.TestCase):
    def setUp(self):
        self.engine = ReplayEngine()
        self.candles = sample_candles()

    def test_processes_all_candles_in_order(self):
        result = self.engine.run(self.candles, HistoryAwareStrategy())

        self.assertEqual(result.candles_processed, 4)
        self.assertEqual(result.first_timestamp, 100)
        self.assertEqual(result.last_timestamp, 280)
        self.assertEqual(result.signal_count, 0)

    def test_strategy_never_receives_future_candles(self):
        strategy = HistoryAwareStrategy()
        self.engine.run(self.candles, strategy)

        self.assertEqual(
            strategy.observed,
            [
                (100, (100,), ()),
                (160, (100, 160), (100,)),
                (220, (100, 160, 220), (100, 160)),
                (280, (100, 160, 220, 280), (100, 160, 220)),
            ],
        )

    def test_signal_is_eligible_only_from_next_candle(self):
        result = self.engine.run(self.candles, BuyOnFirstClose())

        self.assertEqual(result.signal_count, 1)

        recorded = result.signals[0]
        self.assertEqual(recorded.signal.side, "BUY")
        self.assertEqual(recorded.generated_at, 100)
        self.assertEqual(recorded.eligible_from, 160)
        self.assertEqual(recorded.status, "eligible")

    def test_last_candle_signal_has_no_future_execution_candle(self):
        class LastCandleStrategy:
            def on_candle(self, context):
                if context.index == 3:
                    return StrategySignal("SELL")
                return None

        result = self.engine.run(self.candles, LastCandleStrategy())

        self.assertEqual(result.signal_count, 1)
        self.assertEqual(result.signals[0].generated_at, 280)
        self.assertIsNone(result.signals[0].eligible_from)
        self.assertEqual(result.signals[0].status, "no_next_candle")

    def test_supports_multiple_signals_from_one_decision(self):
        result = self.engine.run(self.candles, MultipleSignalStrategy())

        self.assertEqual(result.signal_count, 2)
        self.assertEqual(
            [item.signal.side for item in result.signals],
            ["BUY", "CLOSE"],
        )
        self.assertEqual(
            [item.eligible_from for item in result.signals],
            [220, 220],
        )

    def test_rejects_out_of_order_candles(self):
        candles = [self.candles[0], self.candles[2], self.candles[1]]

        with self.assertRaisesRegex(ValueError, "strictly increasing"):
            self.engine.run(candles, HistoryAwareStrategy())

    def test_rejects_duplicate_timestamps(self):
        candles = [
            self.candles[0],
            Candle(100, 10, 12, 9, 11),
        ]

        with self.assertRaisesRegex(ValueError, "strictly increasing"):
            self.engine.run(candles, HistoryAwareStrategy())

    def test_rejects_invalid_ohlc(self):
        candles = [Candle(100, 10, 9, 8, 11)]

        with self.assertRaisesRegex(ValueError, "high"):
            self.engine.run(candles, HistoryAwareStrategy())

    def test_rejects_non_finite_values(self):
        candles = [Candle(100, 10, float("nan"), 8, 9)]

        with self.assertRaisesRegex(ValueError, "finite"):
            self.engine.run(candles, HistoryAwareStrategy())

    def test_accepts_historical_storage_mappings(self):
        mappings = [
            {
                "timestamp": 100,
                "open": 10,
                "high": 12,
                "low": 9,
                "close": 11,
                "spread": 2,
            },
            {
                "timestamp": 160,
                "open": 11,
                "high": 13,
                "low": 10,
                "close": 12,
                "spread": 2,
            },
        ]

        result = self.engine.run(mappings, HistoryAwareStrategy())
        self.assertEqual(result.candles_processed, 2)

    def test_empty_history_is_supported(self):
        result = self.engine.run([], HistoryAwareStrategy())

        self.assertEqual(result.candles_processed, 0)
        self.assertIsNone(result.first_timestamp)
        self.assertIsNone(result.last_timestamp)
        self.assertEqual(result.signals, ())


if __name__ == "__main__":
    unittest.main()
