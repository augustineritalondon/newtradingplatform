import unittest
import sys
from collections import deque
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from backtesting import api


class FakeStore:
    def __init__(self):
        self.updated_batches = []
        self.saved_downloads = []

    def update_batch(self, request_id, status, **kwargs):
        self.updated_batches.append((request_id, status, kwargs))

    def save_download(self, download):
        self.saved_downloads.append(dict(download))


class BacktestingFailureTests(unittest.TestCase):
    def setUp(self):
        self.original_store = api.store
        self.original_requests = api.historical_requests
        self.original_queue = api.historical_queue

        self.fake_store = FakeStore()
        api.store = self.fake_store
        api.historical_requests = {}
        api.historical_queue = deque()

    def tearDown(self):
        api.store = self.original_store
        api.historical_requests = self.original_requests
        api.historical_queue = self.original_queue

    def test_failure_cancels_queued_and_processing_batches(self):
        download = {
            "download_id": "download-failed",
            "status": "downloading",
            "total_batches": 3,
        }

        failed = {
            "request_id": "batch-failed",
            "download_id": "download-failed",
            "status": "processing",
        }
        processing = {
            "request_id": "batch-processing",
            "download_id": "download-failed",
            "status": "processing",
        }
        queued = {
            "request_id": "batch-queued",
            "download_id": "download-failed",
            "status": "queued",
        }
        unrelated = {
            "request_id": "other-download-batch",
            "download_id": "another-download",
            "status": "queued",
        }

        api.historical_requests = {
            item["request_id"]: item
            for item in (failed, processing, queued, unrelated)
        }
        api.historical_queue = deque([
            "batch-queued",
            "other-download-batch",
        ])

        api.fail_download(download, failed, "Test failure")

        self.assertEqual(download["status"], "error")
        self.assertEqual(failed["status"], "error")
        self.assertEqual(processing["status"], "cancelled")
        self.assertEqual(queued["status"], "cancelled")
        self.assertEqual(unrelated["status"], "queued")

        self.assertEqual(
            list(api.historical_queue),
            ["other-download-batch"],
        )

        updated = {
            request_id: status
            for request_id, status, _ in self.fake_store.updated_batches
        }
        self.assertEqual(updated["batch-failed"], "error")
        self.assertEqual(updated["batch-processing"], "cancelled")
        self.assertEqual(updated["batch-queued"], "cancelled")

        self.assertEqual(len(self.fake_store.saved_downloads), 1)

    def test_failure_does_not_remove_unrelated_queue_items(self):
        download = {
            "download_id": "download-one",
            "status": "downloading",
        }
        failed = {
            "request_id": "failed-one",
            "download_id": "download-one",
            "status": "processing",
        }
        unrelated = {
            "request_id": "queued-two",
            "download_id": "download-two",
            "status": "queued",
        }

        api.historical_requests = {
            "failed-one": failed,
            "queued-two": unrelated,
        }
        api.historical_queue = deque(["queued-two"])

        api.fail_download(download, failed, "Test failure")

        self.assertEqual(list(api.historical_queue), ["queued-two"])
        self.assertEqual(unrelated["status"], "queued")


if __name__ == "__main__":
    unittest.main()
