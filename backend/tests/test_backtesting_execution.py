import unittest

from backend.backtesting.execution import (
    ExecutionConfig,
    ExecutionSimulator,
)
from backend.backtesting.replay import Candle, RecordedSignal, StrategySignal


def signal(side, eligible_from, generated_at=None):
    return RecordedSignal(
        signal=StrategySignal(side, "test"),
        generated_at=generated_at if generated_at is not None else eligible_from - 60,
        eligible_from=eligible_from,
        status="eligible",
    )


def candles():
    return [
        Candle(100, 100, 101, 99, 100, 0),
        Candle(160, 100, 101, 99, 100, 0),
        Candle(220, 100, 106, 99, 105, 0),
        Candle(280, 105, 106, 104, 105, 0),
    ]


class ExecutionSimulatorTests(unittest.TestCase):
    def test_buy_signal_executes_at_next_candle_open(self):
        result = ExecutionSimulator(
            ExecutionConfig(
                starting_balance=1000,
                volume=1,
                contract_size=1,
                point_size=0.01,
            )
        ).run(candles(), [signal("BUY", 160)])

        self.assertEqual(len(result.open_positions), 1)
        self.assertEqual(result.open_positions[0].entry_timestamp, 160)
        self.assertEqual(result.open_positions[0].entry_price, 100)

    def test_sell_signal_executes_at_next_candle_open(self):
        result = ExecutionSimulator().run(
            candles(), [signal("SELL", 160)]
        )

        self.assertEqual(result.open_positions[0].side, "SELL")
        self.assertEqual(result.open_positions[0].entry_price, 100)

    def test_spread_and_slippage_are_applied(self):
        result = ExecutionSimulator(
            ExecutionConfig(
                point_size=0.1,
                slippage_points=2,
            )
        ).run(
            [
                Candle(100, 100, 101, 99, 100, 0),
                Candle(160, 100, 101, 99, 100, 2),
                Candle(220, 100, 106, 99, 105, 0),
                Candle(280, 105, 106, 104, 105, 0),
            ],
            [signal("BUY", 160)],
        )

        # Two spread points = 0.2 price units; half spread = 0.1.
        # Two slippage points = another 0.2.
        self.assertAlmostEqual(
            result.open_positions[0].entry_price, 100.3
        )

    def test_buy_take_profit_closes_position(self):
        result = ExecutionSimulator(
            ExecutionConfig(take_profit_distance=4)
        ).run(
            candles(),
            [signal("BUY", 160)],
        )

        self.assertEqual(len(result.trades), 1)
        self.assertEqual(result.trades[0].exit_reason, "take_profit")
        self.assertAlmostEqual(result.trades[0].gross_profit, 4)

    def test_buy_stop_loss_closes_position(self):
        market = candles()
        market[2] = Candle(220, 100, 106, 97, 105, 0)

        result = ExecutionSimulator(
            ExecutionConfig(stop_loss_distance=2)
        ).run(
            market,
            [signal("BUY", 160)],
        )

        self.assertEqual(len(result.trades), 1)
        self.assertEqual(result.trades[0].exit_reason, "stop_loss")
        self.assertAlmostEqual(result.trades[0].gross_profit, -2)

    def test_stop_loss_wins_when_both_levels_hit(self):
        market = [
            Candle(100, 100, 101, 99, 100),
            Candle(160, 100, 101, 99, 100),
            Candle(220, 100, 106, 94, 100),
        ]

        result = ExecutionSimulator(
            ExecutionConfig(
                stop_loss_distance=2,
                take_profit_distance=4,
            )
        ).run(market, [signal("BUY", 160)])

        self.assertEqual(len(result.trades), 1)
        self.assertEqual(result.trades[0].exit_reason, "stop_loss")

    def test_sell_stop_loss_closes_position(self):
        market = [
            Candle(100, 100, 101, 99, 100),
            Candle(160, 100, 101, 99, 100),
            Candle(220, 100, 106, 99, 105),
        ]

        result = ExecutionSimulator(
            ExecutionConfig(stop_loss_distance=2)
        ).run(market, [signal("SELL", 160)])

        self.assertEqual(len(result.trades), 1)
        self.assertEqual(result.trades[0].exit_reason, "stop_loss")
        self.assertAlmostEqual(result.trades[0].gross_profit, -2)

    def test_directional_close_only_closes_matching_positions(self):
        market = candles()
        signals = [
            signal("BUY", 160),
            signal("SELL", 160),
            RecordedSignal(
                signal=StrategySignal("CLOSE", "Close BUY only", close_side="BUY"),
                generated_at=160,
                eligible_from=220,
                status="eligible",
            ),
        ]

        result = ExecutionSimulator().run(market, signals)

        self.assertEqual(len(result.trades), 1)
        self.assertEqual(result.trades[0].side, "BUY")
        self.assertEqual(result.trades[0].exit_reason, "strategy_close")
        self.assertEqual(len(result.open_positions), 1)
        self.assertEqual(result.open_positions[0].side, "SELL")

    def test_close_signal_closes_open_position(self):
        result = ExecutionSimulator().run(
            candles(),
            [
                signal("BUY", 160),
                signal("CLOSE", 220),
            ],
        )

        self.assertEqual(len(result.trades), 1)
        self.assertEqual(result.trades[0].exit_reason, "strategy_close")
        self.assertEqual(result.trades[0].exit_timestamp, 220)
        self.assertEqual(result.open_positions, ())

    def test_commission_is_included_in_net_profit(self):
        result = ExecutionSimulator(
            ExecutionConfig(
                commission_per_lot=1,
                take_profit_distance=4,
            )
        ).run(
            candles(),
            [signal("BUY", 160)],
        )

        trade = result.trades[0]
        self.assertEqual(trade.gross_profit, 4)
        self.assertEqual(trade.commission, 2)
        self.assertEqual(trade.net_profit, 2)
        self.assertEqual(result.total_commission, 2)

    def test_maximum_open_positions_is_enforced(self):
        result = ExecutionSimulator(
            ExecutionConfig(max_open_positions=1)
        ).run(
            candles(),
            [
                signal("BUY", 160),
                signal("SELL", 220),
            ],
        )

        self.assertEqual(len(result.open_positions), 1)
        self.assertEqual(result.rejected_signals, 1)

    def test_maximum_daily_trades_is_enforced(self):
        result = ExecutionSimulator(
            ExecutionConfig(max_trades_per_day=1)
        ).run(
            candles(),
            [
                signal("BUY", 160),
                signal("SELL", 220),
            ],
        )

        self.assertEqual(result.rejected_signals, 1)
        self.assertEqual(len(result.open_positions), 1)

    def test_margin_is_reserved_for_open_positions(self):
        result = ExecutionSimulator(
            ExecutionConfig(
                starting_balance=1000,
                volume=1,
                contract_size=10,
                leverage=10,
            )
        ).run(candles(), [signal("BUY", 160)])

        snapshot = result.equity_curve[1]
        self.assertEqual(snapshot.used_margin, 100)
        self.assertEqual(snapshot.free_margin, 900)

    def test_rejects_invalid_execution_configuration(self):
        with self.assertRaisesRegex(ValueError, "volume"):
            ExecutionSimulator(ExecutionConfig(volume=0))

        with self.assertRaisesRegex(ValueError, "point_size"):
            ExecutionSimulator(ExecutionConfig(point_size=-1))

    def test_rejects_non_chronological_candles(self):
        market = candles()
        market[2] = Candle(120, 100, 101, 99, 100)

        with self.assertRaisesRegex(ValueError, "strictly increasing"):
            ExecutionSimulator().run(market, [])

    def test_final_account_snapshot_is_available(self):
        result = ExecutionSimulator().run(
            candles(), [signal("BUY", 160)]
        )

        self.assertEqual(len(result.equity_curve), 4)
        self.assertEqual(result.equity_curve[-1].timestamp, 280)
        self.assertEqual(result.starting_balance, 10_000)


if __name__ == "__main__":
    unittest.main()
