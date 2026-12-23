import asyncio
import json
import tempfile
import unittest
from pathlib import Path

from fastapi import HTTPException, Request

from backend.backtesting import api as backtesting_api
from backend.backtesting.registry import register_strategy, unregister_strategy
from backend.backtesting.run_storage import BacktestRunStore
from backend.backtesting.storage import HistoricalDataStore
from backend.backtesting.replay import StrategySignal


class TestStrategy:
    def on_candle(self, context):
        if context.index == 0:
            return StrategySignal("BUY", "API test entry")
        if context.index == 2:
            return StrategySignal("CLOSE", "API test close")
        return None


def make_request(payload):
    body = json.dumps(payload).encode()
    sent = False

    async def receive():
        nonlocal sent
        if sent:
            return {"type": "http.request", "body": b"", "more_body": False}
        sent = True
        return {"type": "http.request", "body": body, "more_body": False}

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/backtesting/runs",
        "headers": [(b"content-type", b"application/json")],
        "query_string": b"",
        "server": ("testserver", 80),
        "client": ("testclient", 123),
        "scheme": "http",
    }
    return Request(scope, receive)


class BacktestRunApiTests(unittest.TestCase):
    strategy_id = "test-run-api-strategy"

    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database = Path(self.temp_dir.name) / "runs.sqlite3"
        self.original_store = backtesting_api.store
        self.original_run_store = backtesting_api.run_store

        self.store = HistoricalDataStore(self.database)
        self.run_store = BacktestRunStore(self.database)
        backtesting_api.store = self.store
        backtesting_api.run_store = self.run_store

        unregister_strategy(self.strategy_id)
        register_strategy(self.strategy_id, TestStrategy)
        self.insert_candles()

    def tearDown(self):
        unregister_strategy(self.strategy_id)
        backtesting_api.store = self.original_store
        backtesting_api.run_store = self.original_run_store
        self.temp_dir.cleanup()

    def insert_candles(self):
        candles = [
            (1000, 100.0, 102.0, 99.0, 101.0),
            (1060, 101.0, 103.0, 100.0, 102.0),
            (1120, 102.0, 104.0, 101.0, 103.0),
            (1180, 103.0, 105.0, 102.0, 104.0),
        ]
        with self.store.connect() as connection:
            for timestamp, open_, high, low, close in candles:
                connection.execute("""
                    INSERT INTO candles (
                        symbol, timeframe, timestamp, open, high,
                        low, close, tick_volume, spread
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    "Volatility 25 Index", "M1", timestamp,
                    open_, high, low, close, 10, 0
                ))

    def payload(self):
        return {
            "strategy_id": self.strategy_id,
            "symbol": "Volatility 25 Index",
            "timeframe": "M1",
            "start_timestamp": 1000,
            "end_timestamp": 1180,
            "execution": {"starting_balance": 10000}
        }

    def call_run(self, payload):
        return asyncio.run(
            backtesting_api.create_backtest_run(make_request(payload))
        )

    def test_run_completes_and_persists_result(self):
        response = self.call_run(self.payload())
        run = response["run"]

        self.assertEqual(run["status"], "complete")
        self.assertEqual(run["result"]["candles_available"], 4)
        self.assertIn("performance", run["result"])
        self.assertIn("execution", run["result"])
        self.assertIn("replay", run["result"])

        run_id = run["run_id"]
        detail = asyncio.run(backtesting_api.get_backtest_run(run_id))
        self.assertEqual(detail["run"]["status"], "complete")

        history = asyncio.run(backtesting_api.list_backtest_runs())
        self.assertEqual(len(history["runs"]), 1)

        reopened = BacktestRunStore(self.database)
        self.assertIsNotNone(reopened.get_run(run_id)["result"])

    def test_unregistered_strategy_is_rejected(self):
        payload = self.payload()
        payload["strategy_id"] = "not-registered"
        with self.assertRaises(HTTPException) as caught:
            self.call_run(payload)
        self.assertEqual(caught.exception.status_code, 404)

    def test_unknown_execution_option_is_rejected(self):
        payload = self.payload()
        payload["execution"]["unknown_setting"] = 123
        with self.assertRaises(HTTPException) as caught:
            self.call_run(payload)
        self.assertEqual(caught.exception.status_code, 422)

    def test_empty_historical_range_is_rejected(self):
        payload = self.payload()
        payload["start_timestamp"] = 5000
        payload["end_timestamp"] = 6000
        with self.assertRaises(HTTPException) as caught:
            self.call_run(payload)
        self.assertEqual(caught.exception.status_code, 404)

    def test_missing_run_returns_404(self):
        with self.assertRaises(HTTPException) as caught:
            asyncio.run(backtesting_api.get_backtest_run("missing"))
        self.assertEqual(caught.exception.status_code, 404)

    def test_history_limit_is_validated(self):
        with self.assertRaises(HTTPException) as caught:
            asyncio.run(backtesting_api.list_backtest_runs(101))
        self.assertEqual(caught.exception.status_code, 422)


if __name__ == "__main__":
    unittest.main()
