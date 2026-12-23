"""Persistent storage for backtesting runs."""

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

from .storage import DEFAULT_DATABASE


class BacktestRunStore:
    def __init__(self, database_path=DEFAULT_DATABASE):
        self.database_path = Path(database_path)
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        self.initialize()

    @contextmanager
    def connect(self):
        connection = sqlite3.connect(self.database_path)
        connection.row_factory = sqlite3.Row
        try:
            yield connection
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    def initialize(self):
        with self.connect() as connection:
            connection.execute("""
                CREATE TABLE IF NOT EXISTS backtest_runs (
                    run_id TEXT PRIMARY KEY,
                    strategy_id TEXT NOT NULL,
                    symbol TEXT NOT NULL,
                    timeframe TEXT NOT NULL,
                    start_timestamp INTEGER NOT NULL,
                    end_timestamp INTEGER NOT NULL,
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    completed_at TEXT,
                    result_json TEXT,
                    error TEXT
                )
            """)
            connection.execute("""
                CREATE INDEX IF NOT EXISTS idx_backtest_runs_created
                ON backtest_runs(created_at DESC)
            """)

    def now(self):
        return datetime.now(timezone.utc).isoformat()

    def create_run(self, run_id, strategy_id, symbol, timeframe,
                   start_timestamp, end_timestamp):
        with self.connect() as connection:
            connection.execute("""
                INSERT INTO backtest_runs (
                    run_id, strategy_id, symbol, timeframe,
                    start_timestamp, end_timestamp, status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, 'running', ?)
            """, (
                run_id, strategy_id, symbol, timeframe,
                start_timestamp, end_timestamp, self.now()
            ))
        return self.get_run(run_id)

    def complete_run(self, run_id, result):
        encoded = json.dumps(result, allow_nan=False)
        with self.connect() as connection:
            cursor = connection.execute("""
                UPDATE backtest_runs
                SET status='complete', completed_at=?,
                    result_json=?, error=NULL
                WHERE run_id=?
            """, (self.now(), encoded, run_id))
            if cursor.rowcount != 1:
                raise KeyError(f"Run not found: {run_id}")
        return self.get_run(run_id)

    def fail_run(self, run_id, error):
        with self.connect() as connection:
            connection.execute("""
                UPDATE backtest_runs
                SET status='error', completed_at=?, error=?
                WHERE run_id=?
            """, (self.now(), str(error)[:2000], run_id))

    def get_run(self, run_id):
        with self.connect() as connection:
            row = connection.execute(
                "SELECT * FROM backtest_runs WHERE run_id=?",
                (run_id,)
            ).fetchone()

        if row is None:
            return None

        result = dict(row)
        result["result"] = (
            json.loads(result["result_json"])
            if result["result_json"] else None
        )
        result.pop("result_json", None)
        return result

    def list_runs(self, limit=50):
        limit = max(1, min(int(limit), 100))
        with self.connect() as connection:
            rows = connection.execute("""
                SELECT run_id, strategy_id, symbol, timeframe,
                       start_timestamp, end_timestamp, status,
                       created_at, completed_at, error
                FROM backtest_runs
                ORDER BY created_at DESC, rowid DESC
                LIMIT ?
            """, (limit,)).fetchall()
        return [dict(row) for row in rows]
