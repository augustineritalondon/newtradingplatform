import tempfile
import unittest
from pathlib import Path

from backend.backtesting import api as backtesting_api
from backend.backtesting.storage import HistoricalDataStore


class HistoricalRecoveryTests(unittest.TestCase):

    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database = Path(self.temp_dir.name) / "recovery.sqlite3"

        self.original_store = backtesting_api.store
        self.store = HistoricalDataStore(self.database)
        backtesting_api.store = self.store

        backtesting_api.downloads.clear()
        backtesting_api.historical_requests.clear()
        backtesting_api.historical_queue.clear()

    def tearDown(self):
        backtesting_api.store = self.original_store

        backtesting_api.downloads.clear()
        backtesting_api.historical_requests.clear()
        backtesting_api.historical_queue.clear()

        self.temp_dir.cleanup()

    def create_download(self, download_id):
        download = {
            "download_id": download_id,
            "symbol": "Volatility 25 Index",
            "timeframe": "M1",
            "requested_start": 100,
            "requested_end": 300,
            "start_date": "2026-01-01",
            "end_date": "2026-01-01",
            "status": "downloading",
            "candle_count": 0,
            "total_batches": 2,
            "completed_batches": 0,
            "error": None,
            "created_at": "2026-01-01T00:00:00+00:00",
        }
        self.store.save_download(download)
        return download

    def create_batch(self, request_id, download_id, start, status):
        batch = {
            "request_id": request_id,
            "download_id": download_id,
            "symbol": "Volatility 25 Index",
            "timeframe": "M1",
            "start_timestamp": start,
            "end_timestamp": start + 59,
            "status": status,
            "candle_count": 0,
            "error": None,
            "created_at": "2026-01-01T00:00:00+00:00",
            "completed_at": None,
            "attempt_count": 1,
        }
        self.store.save_batch(batch)
        return batch

    def test_failed_download_does_not_requeue_processing_batch(self):
        download_id = "failed-download"
        self.create_download(download_id)

        self.create_batch(
            "failed-batch", download_id, 100, "error"
        )
        self.store.update_batch(
            "failed-batch", "error", error="Test failure"
        )

        self.create_batch(
            "processing-batch", download_id, 200, "processing"
        )

        backtesting_api.recover_downloads()

        recovered = backtesting_api.downloads[download_id]

        self.assertEqual(recovered["status"], "error")
        self.assertEqual(recovered["error"], "Test failure")
        self.assertEqual(len(backtesting_api.historical_queue), 0)

        processing = self.store.get_batch("processing-batch")
        self.assertEqual(processing["status"], "cancelled")

    def test_processing_batch_is_requeued_after_restart(self):
        download_id = "recoverable-download"
        self.create_download(download_id)

        self.create_batch(
            "processing-batch", download_id, 100, "processing"
        )
        self.create_batch(
            "queued-batch", download_id, 200, "queued"
        )

        backtesting_api.recover_downloads()

        recovered = backtesting_api.downloads[download_id]

        self.assertEqual(recovered["status"], "queued")
        self.assertEqual(len(backtesting_api.historical_queue), 2)

        processing = self.store.get_batch("processing-batch")
        self.assertEqual(processing["status"], "queued")

        # The original request identity must be preserved.
        self.assertIn(
            "processing-batch",
            backtesting_api.historical_requests,
        )


if __name__ == "__main__":
    unittest.main()
