import tempfile
import unittest
from pathlib import Path

from backend.backtesting.storage import (
    CandleValidationError,
    HistoricalDataStore,
)


class HistoricalDataStoreTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database = Path(self.temp_dir.name) / "test.sqlite3"
        self.store = HistoricalDataStore(self.database)

    def tearDown(self):
        self.temp_dir.cleanup()

    def candle(self, timestamp, close=101.0):
        return {
            "timestamp": timestamp,
            "open": 100.0,
            "high": max(102.0, close),
            "low": 99.0,
            "close": close,
            "tick_volume": 50,
            "spread": 12,
        }

    def test_save_and_read_chronologically(self):
        self.store.save_candles(
            "Volatility 25 Index",
            "M5",
            [self.candle(300), self.candle(100), self.candle(200)],
        )

        candles = self.store.get_candles(
            "Volatility 25 Index", "M5", 100, 300
        )

        self.assertEqual(
            [c["timestamp"] for c in candles],
            [100, 200, 300],
        )

    def test_duplicate_timestamp_updates_existing_candle(self):
        self.store.save_candles("TEST", "M1", [self.candle(100, 101)])
        self.store.save_candles("TEST", "M1", [self.candle(100, 102)])

        candles = self.store.get_candles("TEST", "M1", 100, 100)

        self.assertEqual(len(candles), 1)
        self.assertEqual(candles[0]["close"], 102)

    def test_date_range_is_inclusive(self):
        self.store.save_candles(
            "TEST", "M1",
            [self.candle(100), self.candle(200), self.candle(300)],
        )

        candles = self.store.get_candles("TEST", "M1", 150, 300)

        self.assertEqual([c["timestamp"] for c in candles], [200, 300])

    def test_invalid_ohlc_is_rejected(self):
        invalid = self.candle(100)
        invalid["high"] = 98

        with self.assertRaises(CandleValidationError):
            self.store.save_candles("TEST", "M1", [invalid])

    def test_coverage(self):
        self.store.save_candles(
            "TEST", "M1", [self.candle(100), self.candle(200)]
        )

        coverage = self.store.get_coverage("TEST", "M1")

        self.assertEqual(coverage["candle_count"], 2)
        self.assertEqual(coverage["first_timestamp"], 100)
        self.assertEqual(coverage["last_timestamp"], 200)


if __name__ == "__main__":
    unittest.main()
