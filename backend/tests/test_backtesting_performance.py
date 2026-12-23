import unittest

from backend.backtesting.execution import (
    AccountSnapshot,
    ClosedTrade,
    ExecutionResult,
)
from backend.backtesting.performance import PerformanceAnalyzer


def make_trade(position_id, gross, commission, net):
    return ClosedTrade(
        position_id=position_id,
        side="BUY",
        volume=1.0,
        entry_timestamp=position_id * 10,
        exit_timestamp=position_id * 10 + 5,
        entry_price=100.0,
        exit_price=100.0 + gross,
        gross_profit=gross,
        commission=commission,
        net_profit=net,
        exit_reason="test",
    )


def make_snapshot(timestamp, equity):
    return AccountSnapshot(
        timestamp=timestamp,
        balance=equity,
        equity=equity,
        used_margin=0.0,
        free_margin=equity,
        open_positions=0,
        daily_trades=0,
        daily_loss_percent=0.0,
    )


def make_result(
    trades=(),
    curve=(),
    starting=1000.0,
    ending_balance=1000.0,
    ending_equity=1000.0,
    total_net=None,
    commission=0.0,
    open_positions=(),
    rejected=0,
):
    trades = tuple(trades)
    return ExecutionResult(
        starting_balance=starting,
        ending_balance=ending_balance,
        ending_equity=ending_equity,
        total_gross_profit=sum(t.gross_profit for t in trades),
        total_commission=commission,
        total_net_profit=(
            sum(t.net_profit for t in trades)
            if total_net is None else total_net
        ),
        trades=trades,
        open_positions=tuple(open_positions),
        equity_curve=tuple(curve),
        rejected_signals=rejected,
    )


class PerformanceAnalyzerTests(unittest.TestCase):

    def setUp(self):
        self.analyzer = PerformanceAnalyzer()

    def test_trade_metrics_and_profit_factor(self):
        execution = make_result(
            trades=(
                make_trade(1, 120.0, 10.0, 110.0),
                make_trade(2, -60.0, 10.0, -70.0),
                make_trade(3, 30.0, 10.0, 20.0),
                make_trade(4, 0.0, 0.0, 0.0),
            ),
            total_net=60.0,
            commission=30.0,
        )
        report = self.analyzer.analyze(execution)

        self.assertEqual(report.total_trades, 4)
        self.assertEqual(report.winning_trades, 2)
        self.assertEqual(report.losing_trades, 1)
        self.assertEqual(report.breakeven_trades, 1)
        self.assertEqual(report.win_rate_percent, 50.0)
        self.assertEqual(report.gross_profit, 150.0)
        self.assertEqual(report.gross_loss, -60.0)
        self.assertEqual(report.net_profit, 60.0)
        self.assertEqual(report.average_win, 65.0)
        self.assertEqual(report.average_loss, -70.0)
        self.assertEqual(report.expected_payoff, 15.0)
        self.assertAlmostEqual(report.profit_factor, 130.0 / 70.0)
        self.assertEqual(report.total_commission, 30.0)

    def test_drawdown_from_equity_peak(self):
        execution = make_result(
            curve=(
                make_snapshot(1, 1100.0),
                make_snapshot(2, 1050.0),
                make_snapshot(3, 900.0),
                make_snapshot(4, 950.0),
                make_snapshot(5, 1200.0),
            ),
            ending_balance=1200.0,
            ending_equity=1200.0,
        )
        report = self.analyzer.analyze(execution)

        self.assertEqual(report.max_drawdown, 200.0)
        self.assertAlmostEqual(
            report.max_drawdown_percent,
            200.0 / 1100.0 * 100.0,
        )
        self.assertEqual(report.recovery_factor, 0.0)
        self.assertEqual(len(report.equity_curve), 5)

    def test_recovery_factor(self):
        execution = make_result(
            trades=(make_trade(1, 150.0, 10.0, 140.0),),
            curve=(
                make_snapshot(1, 1000.0),
                make_snapshot(2, 900.0),
                make_snapshot(3, 1100.0),
            ),
            ending_balance=1140.0,
            ending_equity=1100.0,
            total_net=140.0,
        )
        report = self.analyzer.analyze(execution)

        self.assertEqual(report.max_drawdown, 100.0)
        self.assertEqual(report.recovery_factor, 1.4)
        self.assertEqual(report.account_equity_change, 100.0)
        self.assertEqual(report.account_return_percent, 10.0)

    def test_no_trades_returns_zero_metrics(self):
        report = self.analyzer.analyze(make_result())

        self.assertEqual(report.total_trades, 0)
        self.assertEqual(report.win_rate_percent, 0.0)
        self.assertEqual(report.expected_payoff, 0.0)
        self.assertEqual(report.average_win, 0.0)
        self.assertEqual(report.average_loss, 0.0)
        self.assertIsNone(report.profit_factor)
        self.assertIsNone(report.recovery_factor)

    def test_no_losing_trades_has_undefined_profit_factor(self):
        execution = make_result(
            trades=(make_trade(1, 100.0, 10.0, 90.0),),
            total_net=90.0,
        )
        report = self.analyzer.analyze(execution)

        self.assertIsNone(report.profit_factor)
        self.assertEqual(report.winning_trades, 1)

    def test_no_winning_trades(self):
        execution = make_result(
            trades=(make_trade(1, -50.0, 5.0, -55.0),),
            total_net=-55.0,
        )
        report = self.analyzer.analyze(execution)

        self.assertEqual(report.win_rate_percent, 0.0)
        self.assertEqual(report.average_win, 0.0)
        self.assertEqual(report.average_loss, -55.0)
        self.assertEqual(report.profit_factor, 0.0)

    def test_no_drawdown_has_undefined_recovery_factor(self):
        execution = make_result(
            trades=(make_trade(1, 100.0, 0.0, 100.0),),
            curve=(make_snapshot(1, 1050.0), make_snapshot(2, 1100.0)),
            ending_balance=1100.0,
            ending_equity=1100.0,
            total_net=100.0,
        )
        report = self.analyzer.analyze(execution)

        self.assertEqual(report.max_drawdown, 0.0)
        self.assertEqual(report.max_drawdown_percent, 0.0)
        self.assertIsNone(report.recovery_factor)

    def test_equity_change_is_separate_from_realised_profit(self):
        execution = make_result(
            trades=(make_trade(1, 50.0, 5.0, 45.0),),
            curve=(make_snapshot(1, 1080.0),),
            ending_balance=1045.0,
            ending_equity=1080.0,
            total_net=45.0,
        )
        report = self.analyzer.analyze(execution)

        self.assertEqual(report.realised_net_profit, 45.0)
        self.assertEqual(report.account_equity_change, 80.0)
        self.assertEqual(report.account_return_percent, 8.0)

    def test_open_positions_and_rejected_signal_counts(self):
        execution = make_result(open_positions=(object(),), rejected=3)
        report = self.analyzer.analyze(execution)

        self.assertEqual(report.open_positions, 1)
        self.assertEqual(report.rejected_signals, 3)

    def test_rejects_wrong_input_type(self):
        with self.assertRaises(TypeError):
            self.analyzer.analyze({})

    def test_rejects_non_finite_equity(self):
        execution = make_result(
            curve=(make_snapshot(1, float("nan")),),
        )
        with self.assertRaisesRegex(ValueError, "Equity curve values"):
            self.analyzer.analyze(execution)

    def test_rejects_duplicate_equity_timestamps(self):
        execution = make_result(
            curve=(
                make_snapshot(2, 1000.0),
                make_snapshot(2, 950.0),
            ),
        )
        with self.assertRaisesRegex(ValueError, "timestamps"):
            self.analyzer.analyze(execution)


if __name__ == "__main__":
    unittest.main()
