import tempfile
import unittest
from pathlib import Path

from backend.backtesting.storage import HistoricalDataStore


class HistoricalBatchStorageTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.store = HistoricalDataStore(
            Path(self.temp_dir.name) / "test.sqlite3"
        )
        self.batch = {
            "request_id": "batch-1",
            "download_id": "download-1",
            "symbol": "Volatility 25 Index",
            "timeframe": "M1",
            "start_timestamp": 1000,
            "end_timestamp": 1999,
            "status": "queued",
            "candle_count": 0,
            "error": None,
            "created_at": "2026-12-23T00:00:00+00:00",
            "completed_at": None,
            "attempt_count": 0,
        }
        self.store.save_download({
            "download_id": "download-1",
            "symbol": "Volatility 25 Index",
            "timeframe": "M1",
            "requested_start": 1000,
            "requested_end": 1999,
            "status": "queued",
            "candle_count": 0,
            "error": None,
            "created_at": "2026-12-23T00:00:00+00:00",
            "total_batches": 1,
            "completed_batches": 0,
        })

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_batch_survives_store_reopen(self):
        self.store.save_batch(self.batch)
        reopened = HistoricalDataStore(self.store.database_path)
        saved = reopened.get_batch("batch-1")
        self.assertEqual(saved["status"], "queued")
        self.assertEqual(saved["download_id"], "download-1")

    def test_batch_progress_is_persisted(self):
        self.store.save_batch(self.batch)
        self.store.update_batch(
            "batch-1",
            "processing",
            attempt_count=1,
        )
        saved = self.store.get_batch("batch-1")
        self.assertEqual(saved["status"], "processing")
        self.assertEqual(saved["attempt_count"], 1)

    def test_completed_batch_result_is_persisted(self):
        self.store.save_batch(self.batch)
        self.store.update_batch(
            "batch-1",
            "complete",
            candle_count=900,
            completed_at="2026-12-23T00:01:00+00:00",
        )
        saved = self.store.get_batch("batch-1")
        self.assertEqual(saved["status"], "complete")
        self.assertEqual(saved["candle_count"], 900)
        self.assertIsNotNone(saved["completed_at"])

    def test_batches_are_ordered_by_start_timestamp(self):
        self.store.save_batch(self.batch)
        second = dict(
            self.batch,
            request_id="batch-2",
            start_timestamp=2000,
            end_timestamp=2999,
        )
        self.store.save_batch(second)
        batches = self.store.get_batches("download-1")
        self.assertEqual(
            [batch["request_id"] for batch in batches],
            ["batch-1", "batch-2"],
        )


if __name__ == "__main__":
    unittest.main()
