"""Durable historical-data download API for backtesting."""

from collections import deque
import math
from datetime import date, datetime, time, timedelta, timezone
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request

from .storage import HistoricalDataStore, CandleValidationError

router = APIRouter()
store = HistoricalDataStore()

TIMEFRAME_SECONDS = {
    "M1": 60,
    "M5": 300,
    "M15": 900,
    "H1": 3600,
    "H4": 14400,
}

BATCH_BARS = 900
MAX_RANGE_DAYS = 366

downloads: dict[str, dict[str, Any]] = {}
historical_requests: dict[str, dict[str, Any]] = {}
historical_queue: deque[str] = deque()


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def persist_download(download: dict[str, Any]) -> None:
    store.save_download(download)


def persist_batch(item: dict[str, Any]) -> None:
    store.save_batch(item)


def utc_date_timestamp(value: str, end_of_day: bool = False) -> int:
    try:
        parsed = date.fromisoformat(value)
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=400,
            detail="Dates must use YYYY-MM-DD format",
        )

    moment = datetime.combine(
        parsed + (timedelta(days=1) if end_of_day else timedelta()),
        time.min,
        tzinfo=timezone.utc,
    )

    if end_of_day:
        moment -= timedelta(seconds=1)

    return int(moment.timestamp())


def recover_downloads() -> None:
    """Restore persisted downloads without reviving failed work."""
    downloads.clear()
    historical_requests.clear()
    historical_queue.clear()

    for download in store.list_downloads():
        batches = store.get_batches(download["download_id"])

        if not batches:
            # Older downloads may predate the durable batch ledger.
            downloads[download["download_id"]] = download
            continue

        completed = [b for b in batches if b["status"] == "complete"]
        failed = [b for b in batches if b["status"] == "error"]

        download["completed_batches"] = len(completed)
        download["candle_count"] = sum(
            int(batch.get("candle_count", 0)) for batch in completed
        )

        if failed:
            # A failed download is terminal. Do not requeue any unfinished
            # batch, including one left in processing when the process stopped.
            failure_message = (
                failed[0].get("error") or "A historical batch failed"
            )

            for batch in batches:
                item = dict(batch)

                if item["status"] in {"queued", "processing"}:
                    item["status"] = "cancelled"
                    item["error"] = "Cancelled because another batch failed"
                    store.update_batch(
                        item["request_id"],
                        "cancelled",
                        error=item["error"],
                    )

                historical_requests[item["request_id"]] = item

            download["status"] = "error"
            download["error"] = failure_message
            download["completed_at"] = (
                download.get("completed_at") or now_iso()
            )

        else:
            active = []

            for batch in batches:
                item = dict(batch)

                if item["status"] == "processing":
                    # Reuse the original request ID so a late MT5 response
                    # remains identifiable after a backend restart.
                    item["status"] = "queued"
                    store.update_batch(item["request_id"], "queued")

                historical_requests[item["request_id"]] = item

                if item["status"] == "queued":
                    historical_queue.append(item["request_id"])
                    active.append(item)

            if active:
                download["status"] = "queued"
                download["error"] = None
                download.pop("completed_at", None)

            elif len(completed) == len(batches):
                download["status"] = "complete"
                download["error"] = None
                download["completed_at"] = (
                    download.get("completed_at") or now_iso()
                )

            else:
                download["status"] = "error"
                download["error"] = "No recoverable batches remain"
                download["completed_at"] = (
                    download.get("completed_at") or now_iso()
                )

        downloads[download["download_id"]] = download
        persist_download(download)


def fail_download(
    download: dict[str, Any],
    item: dict[str, Any],
    message: str,
) -> None:
    item["status"] = "error"
    item["error"] = message
    item["completed_at"] = now_iso()
    store.update_batch(
        item["request_id"],
        "error",
        error=message,
        completed_at=item["completed_at"],
    )

    download["status"] = "error"
    download["error"] = message
    download["completed_at"] = now_iso()

    # Cancel every other active batch belonging to this failed download.
    # Processing batches may already have been handed to MT5; marking them
    # cancelled ensures their late responses are rejected by the result API.
    cancelled_request_ids = set()

    for other in historical_requests.values():
        if (
            other["download_id"] == download["download_id"]
            and other["status"] in ("queued", "processing")
        ):
            other["status"] = "cancelled"
            other["error"] = "Cancelled because another batch failed"
            cancelled_request_ids.add(other["request_id"])

            store.update_batch(
                other["request_id"],
                "cancelled",
                error=other["error"],
            )

    # Remove only this download's cancelled requests. Preserve other downloads.
    if cancelled_request_ids:
        remaining_requests = [
            request_id
            for request_id in historical_queue
            if request_id not in cancelled_request_ids
        ]
        historical_queue.clear()
        historical_queue.extend(remaining_requests)

    persist_download(download)


# Restore work whenever this module is loaded by the backend.
recover_downloads()


@router.post("/api/backtesting/data/request")
async def create_historical_download(request: Request):
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Request must be an object")

    symbol = str(payload.get("symbol", "")).strip()
    timeframe = str(payload.get("timeframe", "")).upper().strip()
    start_date = str(payload.get("start_date", "")).strip()
    end_date = str(payload.get("end_date", "")).strip()

    if not symbol:
        raise HTTPException(status_code=400, detail="A symbol is required")

    if timeframe not in TIMEFRAME_SECONDS:
        raise HTTPException(status_code=400, detail="Unsupported timeframe")

    start_timestamp = utc_date_timestamp(start_date)
    end_timestamp = utc_date_timestamp(end_date, end_of_day=True)

    if end_timestamp < start_timestamp:
        raise HTTPException(status_code=400, detail="End date precedes start date")

    if end_timestamp - start_timestamp >= MAX_RANGE_DAYS * 86400:
        raise HTTPException(
            status_code=400,
            detail=f"Historical range cannot exceed {MAX_RANGE_DAYS} days",
        )

    download_id = str(uuid4())
    seconds_per_batch = TIMEFRAME_SECONDS[timeframe] * BATCH_BARS

    download = {
        "download_id": download_id,
        "symbol": symbol,
        "timeframe": timeframe,
        "start_date": start_date,
        "end_date": end_date,
        "requested_start": start_timestamp,
        "requested_end": end_timestamp,
        "status": "queued",
        "total_batches": 0,
        "completed_batches": 0,
        "candle_count": 0,
        "error": None,
        "created_at": now_iso(),
    }

    cursor = start_timestamp

    while cursor <= end_timestamp:
        batch_end = min(cursor + seconds_per_batch - 1, end_timestamp)
        request_id = str(uuid4())

        item = {
            "request_id": request_id,
            "download_id": download_id,
            "symbol": symbol,
            "timeframe": timeframe,
            "start_timestamp": cursor,
            "end_timestamp": batch_end,
            "status": "queued",
            "candle_count": 0,
            "error": None,
            "created_at": now_iso(),
            "completed_at": None,
            "attempt_count": 0,
        }

        # Persist each batch before making it available to MT5.
        persist_batch(item)
        historical_requests[request_id] = item
        historical_queue.append(request_id)
        download["total_batches"] += 1
        cursor = batch_end + 1

    downloads[download_id] = download
    persist_download(download)

    return {
        "download_id": download_id,
        "status": download["status"],
        "symbol": symbol,
        "timeframe": timeframe,
        "total_batches": download["total_batches"],
    }


@router.get("/api/backtesting/data/next-request")
def get_next_historical_request():
    while historical_queue:
        request_id = historical_queue.popleft()
        item = historical_requests.get(request_id)

        if item and item["status"] == "queued":
            item["status"] = "processing"
            item["attempt_count"] = int(item.get("attempt_count", 0)) + 1
            store.update_batch(
                request_id,
                "processing",
                attempt_count=item["attempt_count"],
            )

            download = downloads[item["download_id"]]
            download["status"] = "downloading"
            persist_download(download)

            return {
                "request_id": item["request_id"],
                "download_id": item["download_id"],
                "symbol": item["symbol"],
                "timeframe": item["timeframe"],
                "start_timestamp": item["start_timestamp"],
                "end_timestamp": item["end_timestamp"],
            }

    return {"request": None}


@router.post("/api/backtesting/data/result")
async def receive_historical_result(request: Request):
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Result must be an object")

    request_id = str(payload.get("request_id", ""))
    item = historical_requests.get(request_id)

    if item is None:
        # A request may have been recovered after a restart.
        item = store.get_batch(request_id)
        if item is not None:
            historical_requests[request_id] = item
            download = store.get_download(item["download_id"])
            if download is not None:
                downloads[item["download_id"]] = download
        else:
            raise HTTPException(status_code=404, detail="Unknown historical request")

    if item["status"] == "complete":
        # Idempotent acknowledgement: never count or store the batch twice.
        return {
            "status": "complete",
            "request_id": request_id,
            "download_id": item["download_id"],
            "batch_candle_count": item.get("candle_count", 0),
            "duplicate_result": True,
        }

    if item["status"] not in ("processing", "queued"):
        raise HTTPException(status_code=409, detail="Request is not active")

    if payload.get("symbol") != item["symbol"]:
        raise HTTPException(status_code=400, detail="Symbol does not match request")

    if str(payload.get("timeframe", "")).upper() != item["timeframe"]:
        raise HTTPException(status_code=400, detail="Timeframe does not match request")

    download = downloads.get(item["download_id"])
    if download is None:
        download = store.get_download(item["download_id"])
        if download is None:
            raise HTTPException(status_code=404, detail="Unknown download")
        downloads[item["download_id"]] = download

    error = payload.get("error")

    if error:
        message = str(error)
        fail_download(download, item, message)
        return {
            "status": "error",
            "request_id": request_id,
            "error": message,
        }

    candles = payload.get("candles")

    if not isinstance(candles, list):
        raise HTTPException(status_code=400, detail="Candles must be an array")

    if not candles:
        message = "MT5 returned no candles for this batch"
        fail_download(download, item, message)
        return {
            "status": "error",
            "request_id": request_id,
            "error": message,
        }

    try:
        for candle in candles:
            timestamp = int(candle["timestamp"])
            if not (
                item["start_timestamp"]
                <= timestamp
                <= item["end_timestamp"]
            ):
                raise CandleValidationError(
                    "MT5 returned a candle outside the requested batch"
                )

        saved_count = store.save_candles(
            item["symbol"],
            item["timeframe"],
            candles,
        )
    except (CandleValidationError, KeyError, TypeError, ValueError) as exc:
        message = str(exc)
        fail_download(download, item, message)
        return {
            "status": "error",
            "request_id": request_id,
            "error": message,
        }

    item["status"] = "complete"
    item["candle_count"] = saved_count
    item["completed_at"] = now_iso()

    store.update_batch(
        request_id,
        "complete",
        candle_count=saved_count,
        completed_at=item["completed_at"],
    )

    # Recalculate from persisted batch records so a replayed response
    # cannot increment the parent download twice.
    batches = store.get_batches(download["download_id"])
    completed = [batch for batch in batches if batch["status"] == "complete"]

    download["completed_batches"] = len(completed)
    download["candle_count"] = sum(
        int(batch.get("candle_count", 0)) for batch in completed
    )

    if download["completed_batches"] == download["total_batches"]:
        download["status"] = "complete"
        download["error"] = None
        download["completed_at"] = now_iso()
    else:
        download["status"] = "downloading"

    persist_download(download)

    return {
        "status": download["status"],
        "request_id": request_id,
        "download_id": download["download_id"],
        "batch_candle_count": saved_count,
        "completed_batches": download["completed_batches"],
        "total_batches": download["total_batches"],
    }


@router.get("/api/backtesting/data/status/{download_id}")
def get_historical_download_status(download_id: str):
    download = downloads.get(download_id)

    if download is None:
        download = store.get_download(download_id)

    if download is None:
        raise HTTPException(status_code=404, detail="Unknown download")

    return download


@router.get("/api/backtesting/data/candles")
def get_stored_historical_candles(
    symbol: str,
    timeframe: str,
    start_timestamp: int,
    end_timestamp: int,
):
    timeframe = timeframe.upper()

    if timeframe not in TIMEFRAME_SECONDS:
        raise HTTPException(status_code=400, detail="Unsupported timeframe")

    try:
        candles = store.get_candles(
            symbol,
            timeframe,
            start_timestamp,
            end_timestamp,
        )
        coverage = store.get_coverage(symbol, timeframe)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return {
        "symbol": symbol,
        "timeframe": timeframe,
        "count": len(candles),
        "coverage": coverage,
        "candles": candles,
    }

# BACKTEST_RUN_API_V1
# Run execution is deliberately isolated from all MT5 live-trade queues.

from dataclasses import asdict, fields, is_dataclass
from uuid import uuid4

from .execution import ExecutionConfig, ExecutionSimulator
from .performance import PerformanceAnalyzer
from .registry import get_strategy_factory
from .replay import Candle, ReplayEngine
from .run_storage import BacktestRunStore


run_store = BacktestRunStore()


def _backtest_json_value(value):
    if is_dataclass(value):
        return _backtest_json_value(asdict(value))
    if isinstance(value, dict):
        return {
            str(key): _backtest_json_value(item)
            for key, item in value.items()
        }
    if isinstance(value, (tuple, list)):
        return [_backtest_json_value(item) for item in value]
    return value


def _validate_backtest_run_payload(payload):
    if not isinstance(payload, dict):
        raise HTTPException(
            status_code=422,
            detail="Request body must be a JSON object.",
        )

    strategy_id = payload.get("strategy_id")
    symbol = payload.get("symbol")
    timeframe = payload.get("timeframe")
    start_timestamp = payload.get("start_timestamp")
    end_timestamp = payload.get("end_timestamp")
    execution_values = payload.get("execution", {})

    if not isinstance(strategy_id, str) or not strategy_id.strip():
        raise HTTPException(
            status_code=422,
            detail="A non-empty strategy_id is required.",
        )

    if not isinstance(symbol, str) or not symbol.strip():
        raise HTTPException(
            status_code=422,
            detail="A non-empty symbol is required.",
        )

    if timeframe not in TIMEFRAME_SECONDS:
        raise HTTPException(
            status_code=422,
            detail="Unsupported timeframe.",
        )

    for field_name, value in (
        ("start_timestamp", start_timestamp),
        ("end_timestamp", end_timestamp),
    ):
        if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
            raise HTTPException(
                status_code=422,
                detail=f"{field_name} must be a positive integer.",
            )

    if start_timestamp > end_timestamp:
        raise HTTPException(
            status_code=422,
            detail="start_timestamp must not be after end_timestamp.",
        )

    if not isinstance(execution_values, dict):
        raise HTTPException(
            status_code=422,
            detail="execution must be a JSON object.",
        )

    allowed_execution_fields = {
        item.name for item in fields(ExecutionConfig)
    }
    unknown_fields = set(execution_values) - allowed_execution_fields

    if unknown_fields:
        raise HTTPException(
            status_code=422,
            detail=(
                "Unknown execution configuration field(s): "
                + ", ".join(sorted(unknown_fields))
            ),
        )

    try:
        execution_config = ExecutionConfig(**execution_values)
        execution_config.validate()
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    return {
        "strategy_id": strategy_id.strip(),
        "symbol": symbol.strip(),
        "timeframe": timeframe,
        "start_timestamp": start_timestamp,
        "end_timestamp": end_timestamp,
        "execution_config": execution_config,
    }


@router.post("/api/backtesting/runs")
async def create_backtest_run(request: Request):
    try:
        payload = await request.json()
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail="Request body must contain valid JSON.",
        ) from exc

    validated = _validate_backtest_run_payload(payload)

    strategy_id = validated["strategy_id"]
    strategy_factory = get_strategy_factory(strategy_id)

    if strategy_factory is None:
        raise HTTPException(
            status_code=404,
            detail=f"No registered backtesting strategy: {strategy_id}",
        )

    symbol = validated["symbol"]
    timeframe = validated["timeframe"]
    start_timestamp = validated["start_timestamp"]
    end_timestamp = validated["end_timestamp"]
    execution_config = validated["execution_config"]

    try:
        stored_candles = store.get_candles(
            symbol,
            timeframe,
            start_timestamp,
            end_timestamp,
        )
    except (ValueError, CandleValidationError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    if not stored_candles:
        raise HTTPException(
            status_code=404,
            detail="No stored historical candles were found for this range.",
        )

    run_id = str(uuid4())

    run_store.create_run(
        run_id=run_id,
        strategy_id=strategy_id,
        symbol=symbol,
        timeframe=timeframe,
        start_timestamp=start_timestamp,
        end_timestamp=end_timestamp,
    )

    try:
        candles = tuple(
            Candle.from_mapping(item)
            for item in stored_candles
        )

        warmup_candles = ()
        h4_candles = ()
        strategy_settings = None

        if strategy_id == "scalping":
            try:
                from ..strategy_config import read_config
            except ImportError:
                from strategy_config import read_config

            if timeframe != "M15":
                raise ValueError(
                    "EMA Scalp V1 uses M15 entry candles. Select M15 for this backtest."
                )

            shared_config = read_config()
            settings = shared_config.get("settings", {})
            target = float(settings.get("profitTargetUsd", 5.0))
            positions_per_signal = int(settings.get("positionsPerSignal", 1))
            # Backtesting volume comes from the Backtesting page configuration.
            # Strategy-page lot sizing must not silently replace the user's input.
            strategy_volume = float(execution_config.volume)

            strategy_settings = {
                "profit_target_account_currency": target,
                "positions_per_signal": positions_per_signal,
                "lot_size_mode": "backtest_volume",
            }

            strategy = strategy_factory(
                profit_target=target,
                positions_per_signal=positions_per_signal,
            )

            specs = store.get_instrument_specs(symbol)
            if not specs:
                raise ValueError(
                    f"No saved MT5 instrument specifications for {symbol}. "
                    "Wait for an MT5 snapshot and try again."
                )

            try:
                volume_min = float(specs["volume_min"])
                volume_max = float(specs["volume_max"])
                volume_step = float(specs["volume_step"])
            except (KeyError, TypeError, ValueError) as exc:
                raise ValueError(
                    "MT5 instrument volume specifications are missing or invalid."
                ) from exc

            volume_specs = {
                "minimum volume": volume_min,
                "maximum volume": volume_max,
                "volume step": volume_step,
            }
            invalid_volume_specs = [
                name for name, value in volume_specs.items()
                if not math.isfinite(value) or value <= 0
            ]
            if invalid_volume_specs or volume_min > volume_max:
                raise ValueError(
                    "MT5 instrument volume specifications are invalid: "
                    + ", ".join(invalid_volume_specs or ["minimum/maximum range"])
                )

            if not math.isfinite(strategy_volume) or strategy_volume <= 0:
                raise ValueError(
                    "Backtesting volume must be a positive finite number."
                )

            if not volume_min <= strategy_volume <= volume_max:
                raise ValueError(
                    f"Backtesting volume {strategy_volume:g} is outside this "
                    f"instrument's MT5 range ({volume_min:g} to {volume_max:g})."
                )

            step_count = (strategy_volume - volume_min) / volume_step
            if abs(step_count - round(step_count)) > 1e-7:
                raise ValueError(
                    f"Backtesting volume {strategy_volume:g} does not match this "
                    f"instrument's MT5 volume step of {volume_step:g}."
                )

            required_specs = (
                "point", "contract_size", "tick_size",
                "tick_value_profit", "tick_value_loss",
            )
            missing_specs = [
                key for key in required_specs
                if not math.isfinite(float(specs.get(key) or 0))
                or float(specs.get(key) or 0) <= 0
            ]
            if missing_specs:
                raise ValueError(
                    "MT5 instrument specifications are incomplete or invalid: "
                    + ", ".join(missing_specs)
                )

            # Keep the user's selected volume and use MT5 contract/tick metadata.
            # EMA Scalp has no fixed stop loss or price-distance take profit.
            execution_values = asdict(execution_config)
            execution_values.update({
                "volume": strategy_volume,
                "contract_size": float(specs["contract_size"]),
                "point_size": float(specs["point"]),
                "tick_size": float(specs["tick_size"]),
                "tick_value_profit": float(specs["tick_value_profit"]),
                "tick_value_loss": float(specs["tick_value_loss"]),
                "profit_target_money": target,
                "stop_loss_distance": None,
                "take_profit_distance": None,
            })
            execution_config = ExecutionConfig(**execution_values)
            execution_config.validate()

            # Fetch closed M15 bars before the selected period for EMA seeding.
            warmup_rows = store.get_candles(
                symbol,
                "M15",
                max(1, start_timestamp - (22 * 900)),
                start_timestamp - 1,
            )
            warmup_candles = tuple(
                Candle.from_mapping(item) for item in warmup_rows
            )

            # H4 trend candles are supplied separately and filtered by replay
            # according to their actual close time to prevent look-ahead.
            higher_rows = store.get_candles(
                symbol,
                "H4",
                max(1, start_timestamp - (22 * 14400)),
                end_timestamp,
            )
            h4_candles = tuple(
                Candle.from_mapping(item) for item in higher_rows
            )

            if len(h4_candles) < 21:
                raise ValueError(
                    "EMA Scalp V1 needs at least 21 stored H4 candles "
                    "before its trend can be evaluated. Request more H4 history."
                )

            strategy_settings.update({
                "volume_lots": strategy_volume,
                "instrument_minimum_lots": volume_min,
                "instrument_volume_step": volume_step,
                "instrument_maximum_lots": volume_max,
                "account_currency": "MT5 account currency",
                "warmup_m15_candles": len(warmup_candles),
                "stored_h4_candles": len(h4_candles),
            })
        else:
            strategy = strategy_factory()

        if strategy is None or not callable(
            getattr(strategy, "on_candle", None)
        ):
            raise TypeError(
                "Registered strategy factory must return an object "
                "implementing on_candle(context)."
            )

        replay_result = ReplayEngine().run(
            candles,
            strategy,
            timeframes={"H4": h4_candles},
            timeframe_seconds=TIMEFRAME_SECONDS[timeframe],
            warmup_candles=warmup_candles,
        )

        execution_result = ExecutionSimulator(
            execution_config
        ).run(
            candles,
            replay_result.signals,
        )

        performance_report = PerformanceAnalyzer().analyze(
            execution_result
        )

        result = {
            "run_id": run_id,
            "strategy_id": strategy_id,
            "symbol": symbol,
            "timeframe": timeframe,
            "start_timestamp": start_timestamp,
            "end_timestamp": end_timestamp,
            "candles_available": len(candles),
            "execution_config": asdict(execution_config),
            "strategy_settings": strategy_settings,
            "replay": _backtest_json_value(replay_result),
            "execution": _backtest_json_value(execution_result),
            "performance": _backtest_json_value(performance_report),
        }

        saved_run = run_store.complete_run(run_id, result)

        return {"run": saved_run}

    except Exception as exc:
        run_store.fail_run(run_id, str(exc))
        raise HTTPException(
            status_code=500,
            detail=f"Backtesting run failed: {exc}",
        ) from exc


@router.get("/api/backtesting/runs")
async def list_backtest_runs(limit: int = 50):
    if limit < 1 or limit > 100:
        raise HTTPException(
            status_code=422,
            detail="limit must be between 1 and 100.",
        )

    return {"runs": run_store.list_runs(limit=limit)}


@router.get("/api/backtesting/runs/{run_id}")
async def get_backtest_run(run_id: str):
    saved_run = run_store.get_run(run_id)

    if saved_run is None:
        raise HTTPException(
            status_code=404,
            detail="Backtesting run not found.",
        )

    return {"run": saved_run}
