"""Persistent, validated historical candle storage."""

import math
from contextlib import contextmanager
import sqlite3
from pathlib import Path
from typing import Any, Iterable, Iterator


DEFAULT_DATABASE = (
    Path(__file__).resolve().parents[1] / "data" / "backtesting.sqlite3"
)


class CandleValidationError(ValueError):
    pass


class HistoricalDataStore:
    def __init__(self, database_path: str | Path = DEFAULT_DATABASE):
        self.database_path = Path(database_path)
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        self.initialize()

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        """Provide a managed SQLite connection with guaranteed cleanup."""
        connection = sqlite3.connect(self.database_path)
        connection.row_factory = sqlite3.Row

        try:
            connection.execute("PRAGMA foreign_keys = ON")
            yield connection
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    def initialize(self):
        with self.connect() as connection:
            connection.execute("PRAGMA journal_mode = WAL")

            connection.execute("""
                CREATE TABLE IF NOT EXISTS candles (
                    symbol TEXT NOT NULL,
                    timeframe TEXT NOT NULL,
                    timestamp INTEGER NOT NULL,
                    open REAL NOT NULL,
                    high REAL NOT NULL,
                    low REAL NOT NULL,
                    close REAL NOT NULL,
                    tick_volume INTEGER NOT NULL DEFAULT 0,
                    spread INTEGER NOT NULL DEFAULT 0,
                    PRIMARY KEY (symbol, timeframe, timestamp)
                )
            """)

            connection.execute("""
                CREATE TABLE IF NOT EXISTS instrument_specs (
                    symbol TEXT PRIMARY KEY,
                    digits INTEGER NOT NULL,
                    point REAL NOT NULL,
                    volume_min REAL NOT NULL,
                    volume_max REAL NOT NULL,
                    volume_step REAL NOT NULL,
                    contract_size REAL NOT NULL,
                    tick_size REAL NOT NULL,
                    tick_value REAL NOT NULL,
                    tick_value_profit REAL NOT NULL,
                    tick_value_loss REAL NOT NULL,
                    updated_at TEXT NOT NULL
                )
            """)

            connection.execute("""
                CREATE INDEX IF NOT EXISTS idx_candles_range
                ON candles(symbol, timeframe, timestamp)
            """)

            connection.execute("""
                CREATE TABLE IF NOT EXISTS data_downloads (
                    download_id TEXT PRIMARY KEY,
                    symbol TEXT NOT NULL,
                    timeframe TEXT NOT NULL,
                    requested_start INTEGER NOT NULL,
                    requested_end INTEGER NOT NULL,
                    status TEXT NOT NULL,
                    candle_count INTEGER NOT NULL DEFAULT 0,
                    error TEXT,
                    created_at TEXT NOT NULL,
                    completed_at TEXT
                )
            """)
            connection.execute("""
                CREATE TABLE IF NOT EXISTS historical_batches (
                    request_id TEXT PRIMARY KEY,
                    download_id TEXT NOT NULL,
                    symbol TEXT NOT NULL,
                    timeframe TEXT NOT NULL,
                    start_timestamp INTEGER NOT NULL,
                    end_timestamp INTEGER NOT NULL,
                    status TEXT NOT NULL,
                    candle_count INTEGER NOT NULL DEFAULT 0,
                    error TEXT,
                    created_at TEXT NOT NULL,
                    completed_at TEXT,
                    attempt_count INTEGER NOT NULL DEFAULT 0
                )
            """)

            connection.execute("""
                CREATE INDEX IF NOT EXISTS idx_historical_batches_download
                ON historical_batches(download_id, status)
            """)

            existing_columns = {
                row["name"]
                for row in connection.execute(
                    "PRAGMA table_info(data_downloads)"
                ).fetchall()
            }

            migrations = {
                "start_date": "TEXT",
                "end_date": "TEXT",
                "total_batches": "INTEGER NOT NULL DEFAULT 0",
                "completed_batches": "INTEGER NOT NULL DEFAULT 0",
            }

            for column, definition in migrations.items():
                if column not in existing_columns:
                    connection.execute(
                        f"ALTER TABLE data_downloads ADD COLUMN {column} {definition}"
                    )

    def save_instrument_specs(self, specifications: Iterable[dict[str, Any]]) -> int:
        from datetime import datetime, timezone

        rows = []
        for item in specifications:
            if not isinstance(item, dict):
                continue
            symbol = str(item.get("symbol", "")).strip()
            if not symbol:
                continue

            required = (
                "digits", "point", "volume_min", "volume_max",
                "volume_step", "contract_size", "tick_size",
                "tick_value", "tick_value_profit", "tick_value_loss",
            )
            try:
                values = [float(item[key]) for key in required]
            except (KeyError, TypeError, ValueError, OverflowError):
                continue

            if not all(math.isfinite(value) for value in values):
                continue
            if any(value <= 0 for value in values):
                continue

            rows.append((
                symbol, int(values[0]), *values[1:],
                datetime.now(timezone.utc).isoformat(),
            ))

        if not rows:
            return 0

        with self.connect() as connection:
            connection.executemany("""
                INSERT INTO instrument_specs (
                    symbol, digits, point, volume_min, volume_max,
                    volume_step, contract_size, tick_size, tick_value,
                    tick_value_profit, tick_value_loss, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(symbol) DO UPDATE SET
                    digits=excluded.digits,
                    point=excluded.point,
                    volume_min=excluded.volume_min,
                    volume_max=excluded.volume_max,
                    volume_step=excluded.volume_step,
                    contract_size=excluded.contract_size,
                    tick_size=excluded.tick_size,
                    tick_value=excluded.tick_value,
                    tick_value_profit=excluded.tick_value_profit,
                    tick_value_loss=excluded.tick_value_loss,
                    updated_at=excluded.updated_at
            """, rows)

        return len(rows)

    def get_instrument_specs(self, symbol: str) -> dict[str, Any] | None:
        with self.connect() as connection:
            row = connection.execute(
                "SELECT * FROM instrument_specs WHERE symbol = ?",
                (str(symbol).strip(),),
            ).fetchone()
        return dict(row) if row else None

    def save_download(self, download: dict[str, Any]) -> None:
        with self.connect() as connection:
            connection.execute("""
                INSERT INTO data_downloads (
                    download_id, symbol, timeframe,
                    requested_start, requested_end,
                    status, candle_count, error,
                    created_at, completed_at,
                    start_date, end_date,
                    total_batches, completed_batches
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(download_id) DO UPDATE SET
                    status = excluded.status,
                    candle_count = excluded.candle_count,
                    error = excluded.error,
                    completed_at = excluded.completed_at,
                    total_batches = excluded.total_batches,
                    completed_batches = excluded.completed_batches
            """, (
                download["download_id"],
                download["symbol"],
                download["timeframe"],
                download["requested_start"],
                download["requested_end"],
                download["status"],
                download.get("candle_count", 0),
                download.get("error"),
                download["created_at"],
                download.get("completed_at"),
                download.get("start_date"),
                download.get("end_date"),
                download.get("total_batches", 0),
                download.get("completed_batches", 0),
            ))

    def get_download(self, download_id: str) -> dict[str, Any] | None:
        with self.connect() as connection:
            row = connection.execute(
                "SELECT * FROM data_downloads WHERE download_id = ?",
                (download_id,),
            ).fetchone()

        return dict(row) if row else None

    def save_batch(self, batch: dict[str, Any]) -> None:
        with self.connect() as connection:
            connection.execute("""
                INSERT INTO historical_batches (
                    request_id, download_id, symbol, timeframe,
                    start_timestamp, end_timestamp, status,
                    candle_count, error, created_at, completed_at,
                    attempt_count
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(request_id) DO UPDATE SET
                    status = excluded.status,
                    candle_count = excluded.candle_count,
                    error = excluded.error,
                    completed_at = excluded.completed_at,
                    attempt_count = excluded.attempt_count
            """, (
                batch["request_id"],
                batch["download_id"],
                batch["symbol"],
                batch["timeframe"],
                batch["start_timestamp"],
                batch["end_timestamp"],
                batch["status"],
                batch.get("candle_count", 0),
                batch.get("error"),
                batch["created_at"],
                batch.get("completed_at"),
                batch.get("attempt_count", 0),
            ))

    def update_batch(
        self,
        request_id: str,
        status: str,
        candle_count: int | None = None,
        error: str | None = None,
        completed_at: str | None = None,
        attempt_count: int | None = None,
    ) -> None:
        updates = ["status = ?", "error = ?"]
        values: list[Any] = [status, error]

        if candle_count is not None:
            updates.append("candle_count = ?")
            values.append(candle_count)

        if completed_at is not None:
            updates.append("completed_at = ?")
            values.append(completed_at)

        if attempt_count is not None:
            updates.append("attempt_count = ?")
            values.append(attempt_count)

        values.append(request_id)

        with self.connect() as connection:
            connection.execute(
                f"UPDATE historical_batches SET {', '.join(updates)} "
                "WHERE request_id = ?",
                values,
            )

    def get_batch(self, request_id: str) -> dict[str, Any] | None:
        with self.connect() as connection:
            row = connection.execute(
                "SELECT * FROM historical_batches WHERE request_id = ?",
                (request_id,),
            ).fetchone()
        return dict(row) if row else None

    def get_batches(self, download_id: str) -> list[dict[str, Any]]:
        with self.connect() as connection:
            rows = connection.execute("""
                SELECT *
                FROM historical_batches
                WHERE download_id = ?
                ORDER BY start_timestamp ASC
            """, (download_id,)).fetchall()
        return [dict(row) for row in rows]

    def list_downloads(self) -> list[dict[str, Any]]:
        with self.connect() as connection:
            rows = connection.execute("""
                SELECT * FROM data_downloads ORDER BY created_at ASC
            """).fetchall()
        return [dict(row) for row in rows]

    @staticmethod
    def validate_candle(candle: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(candle, dict):
            raise CandleValidationError("Candle must be an object")

        try:
            timestamp = int(candle["timestamp"])
            prices = {
                key: float(candle[key])
                for key in ("open", "high", "low", "close")
            }
            tick_volume = int(candle.get("tick_volume", 0))
            spread = int(candle.get("spread", 0))
        except (KeyError, TypeError, ValueError, OverflowError):
            raise CandleValidationError("Missing or invalid candle fields")

        if timestamp <= 0:
            raise CandleValidationError("Timestamp must be positive")

        if not all(math.isfinite(value) and value > 0 for value in prices.values()):
            raise CandleValidationError("Prices must be finite and positive")

        if prices["high"] < max(prices["open"], prices["close"], prices["low"]):
            raise CandleValidationError("High price is inconsistent")

        if prices["low"] > min(prices["open"], prices["close"], prices["high"]):
            raise CandleValidationError("Low price is inconsistent")

        if tick_volume < 0 or spread < 0:
            raise CandleValidationError("Volume and spread cannot be negative")

        return {
            "timestamp": timestamp,
            **prices,
            "tick_volume": tick_volume,
            "spread": spread,
        }

    def save_candles(
        self,
        symbol: str,
        timeframe: str,
        candles: Iterable[dict[str, Any]],
    ) -> int:
        symbol = str(symbol).strip()
        timeframe = str(timeframe).upper().strip()

        if not symbol:
            raise ValueError("Symbol is required")

        if timeframe not in {"M1", "M5", "M15", "H1", "H4"}:
            raise ValueError("Unsupported timeframe")

        validated = [
            self.validate_candle(candle)
            for candle in candles
        ]

        if not validated:
            return 0

        rows = [
            (
                symbol,
                timeframe,
                candle["timestamp"],
                candle["open"],
                candle["high"],
                candle["low"],
                candle["close"],
                candle["tick_volume"],
                candle["spread"],
            )
            for candle in validated
        ]

        with self.connect() as connection:
            connection.executemany("""
                INSERT INTO candles (
                    symbol, timeframe, timestamp,
                    open, high, low, close,
                    tick_volume, spread
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(symbol, timeframe, timestamp)
                DO UPDATE SET
                    open = excluded.open,
                    high = excluded.high,
                    low = excluded.low,
                    close = excluded.close,
                    tick_volume = excluded.tick_volume,
                    spread = excluded.spread
            """, rows)

        return len(validated)

    def get_candles(
        self,
        symbol: str,
        timeframe: str,
        start_timestamp: int,
        end_timestamp: int,
        limit: int | None = None,
    ) -> list[dict[str, Any]]:
        if int(start_timestamp) <= 0 or int(end_timestamp) < int(start_timestamp):
            raise ValueError("Invalid historical date range")

        query = """
            SELECT timestamp, open, high, low, close,
                   tick_volume, spread
            FROM candles
            WHERE symbol = ?
              AND timeframe = ?
              AND timestamp >= ?
              AND timestamp <= ?
            ORDER BY timestamp ASC
        """
        parameters: list[Any] = [
            symbol,
            timeframe.upper(),
            int(start_timestamp),
            int(end_timestamp),
        ]

        if limit is not None:
            if int(limit) <= 0:
                raise ValueError("Limit must be positive")
            query += " LIMIT ?"
            parameters.append(int(limit))

        with self.connect() as connection:
            rows = connection.execute(query, parameters).fetchall()

        return [dict(row) for row in rows]

    def get_coverage(self, symbol: str, timeframe: str) -> dict[str, Any]:
        with self.connect() as connection:
            row = connection.execute("""
                SELECT
                    COUNT(*) AS candle_count,
                    MIN(timestamp) AS first_timestamp,
                    MAX(timestamp) AS last_timestamp
                FROM candles
                WHERE symbol = ? AND timeframe = ?
            """, (symbol, timeframe.upper())).fetchone()

        return dict(row)
