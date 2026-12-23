from collections import deque
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="Rita Trading Platform - MT5 Data API",
    version="1.1.0",
    description="Read-only receiver for MetaTrader 5 account, instrument and candle data."
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

latest_snapshot: dict[str, Any] | None = None
last_received_at: str | None = None

candle_queue: deque[str] = deque()
candle_requests: dict[str, dict[str, Any]] = {}


@app.get("/api/health")
def health():
    return {
        "status": "online",
        "service": "Rita MT5 Data API",
        "snapshot_received": latest_snapshot is not None,
        "last_received_at": last_received_at,
    }


@app.post("/api/mt5/snapshot")
async def receive_mt5_snapshot(request: Request):
    global latest_snapshot, last_received_at
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    if not isinstance(payload, dict):
        raise HTTPException(
            status_code=400,
            detail="Snapshot must be a JSON object"
        )

    latest_snapshot = payload
    last_received_at = datetime.now(timezone.utc).isoformat()
    return {
        "status": "received",
        "received_at": last_received_at,
    }


@app.get("/api/mt5/snapshot")
def get_mt5_snapshot():
    if latest_snapshot is None:
        return {
            "connected": False,
            "message": "Waiting for the first MT5 snapshot",
            "received_at": None,
            "data": None,
        }

    return {
        "connected": True,
        "received_at": last_received_at,
        "data": latest_snapshot,
    }


@app.get("/api/mt5/instruments")
def get_mt5_instruments():
    if latest_snapshot is None:
        return {
            "connected": False,
            "instruments": [],
            "message": "Waiting for MT5 instrument catalogue",
        }

    instruments = latest_snapshot.get("instruments", [])
    if not isinstance(instruments, list):
        instruments = []

    return {
        "connected": True,
        "instruments": instruments,
        "count": len(instruments),
        "received_at": last_received_at,
    }


@app.post("/api/mt5/candles/request")
async def request_mt5_candles(request: Request):
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    symbol = str(payload.get("symbol", "")).strip()
    timeframe = str(payload.get("timeframe", "")).upper().strip()
    count = payload.get("count", 200)

    if not symbol:
        raise HTTPException(status_code=400, detail="A symbol is required")

    if timeframe not in {"M1", "M5", "M15", "H1", "H4"}:
        raise HTTPException(status_code=400, detail="Unsupported timeframe")

    try:
        count = int(count)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Count must be an integer")

    count = max(10, min(count, 1000))

    if latest_snapshot is None:
        raise HTTPException(status_code=503, detail="MT5 has not sent a snapshot")

    catalogue = latest_snapshot.get("instruments", [])
    if symbol not in catalogue:
        raise HTTPException(
            status_code=404,
            detail="Symbol is not present in the MT5 instrument catalogue"
        )

    request_id = str(uuid4())
    candle_requests[request_id] = {
        "request_id": request_id,
        "symbol": symbol,
        "timeframe": timeframe,
        "count": count,
        "status": "queued",
        "candles": None,
        "error": None,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    candle_queue.append(request_id)

    return {
        "request_id": request_id,
        "status": "queued",
        "symbol": symbol,
        "timeframe": timeframe,
    }


@app.get("/api/mt5/candles/next-request")
def get_next_candle_request():
    while candle_queue:
        request_id = candle_queue.popleft()
        item = candle_requests.get(request_id)
        if item and item["status"] == "queued":
            item["status"] = "processing"
            return {
                "request_id": item["request_id"],
                "symbol": item["symbol"],
                "timeframe": item["timeframe"],
                "count": item["count"],
            }

    return {"request": None}


@app.post("/api/mt5/candles/result")
async def receive_candle_result(request: Request):
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    request_id = str(payload.get("request_id", ""))
    item = candle_requests.get(request_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Unknown candle request")

    if payload.get("symbol") != item["symbol"]:
        raise HTTPException(status_code=400, detail="Symbol does not match request")

    if payload.get("timeframe") != item["timeframe"]:
        raise HTTPException(status_code=400, detail="Timeframe does not match request")

    candles = payload.get("candles", [])
    if not isinstance(candles, list):
        raise HTTPException(status_code=400, detail="Candles must be an array")

    item["candles"] = candles
    item["error"] = payload.get("error")
    item["status"] = "error" if item["error"] else "complete"
    item["completed_at"] = datetime.now(timezone.utc).isoformat()

    return {
        "status": item["status"],
        "request_id": request_id,
        "candle_count": len(candles),
    }


@app.get("/api/mt5/candles/{request_id}")
def get_candle_request_status(request_id: str):
    item = candle_requests.get(request_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Unknown candle request")

    return item
