from collections import deque
import json
from pathlib import Path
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

# Persist the latest complete MT5 deal history across backend restarts.
history_file = Path(__file__).resolve().parent / "data" / "mt5_trade_history.json"
latest_trade_history: list[dict[str, Any]] = []
history_received_at: str | None = None
history_account: dict[str, Any] = {}

try:
    if history_file.exists():
        saved_history = json.loads(history_file.read_text())
        latest_trade_history = saved_history.get("deals", [])
        history_received_at = saved_history.get("received_at")
        history_account = saved_history.get("account", {})
except Exception as exc:
    print(f"Could not load persisted MT5 trade history: {exc}")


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


# ---------------------------------------------------------
# MT5 TRADE HISTORY
# ---------------------------------------------------------

def number_value(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def integer_value(value: Any) -> int:
    try:
        return int(value or 0)
    except (TypeError, ValueError):
        return 0


def group_closed_positions(
    deals: list[dict[str, Any]],
    account: dict[str, Any],
) -> list[dict[str, Any]]:
    grouped: dict[int, list[dict[str, Any]]] = {}

    for deal in deals:
        position_id = integer_value(deal.get("position_id"))
        if position_id <= 0:
            continue
        grouped.setdefault(position_id, []).append(deal)

    trades = []

    for position_id, position_deals in grouped.items():
        position_deals.sort(key=lambda item: str(item.get("time", "")))

        entries = [
            deal for deal in position_deals
            if str(deal.get("entry_type", "")).upper() == "IN"
        ]

        exits = [
            deal for deal in position_deals
            if str(deal.get("entry_type", "")).upper() in {"OUT", "OUT_BY"}
        ]

        # INOUT represents a reversal. Do not misreport it as a
        # straightforward completed position.
        if not entries or not exits:
            continue

        entry_volume = sum(number_value(d.get("volume")) for d in entries)
        exit_volume = sum(number_value(d.get("volume")) for d in exits)

        if entry_volume <= 0 or exit_volume <= 0:
            continue

        tolerance = max(0.00000001, entry_volume * 0.000001)

        # Only show fully closed positions in the Closed Positions table.
        if abs(entry_volume - exit_volume) > tolerance:
            continue

        directional_entries = [
            d for d in entries
            if str(d.get("deal_type", "")).upper() in {"BUY", "SELL"}
        ]

        if not directional_entries:
            continue

        direction = str(directional_entries[0]["deal_type"]).upper()

        weighted_entry = sum(
            number_value(d.get("price")) * number_value(d.get("volume"))
            for d in entries
        ) / entry_volume

        weighted_exit = sum(
            number_value(d.get("price")) * number_value(d.get("volume"))
            for d in exits
        ) / exit_volume

        gross_profit = sum(number_value(d.get("profit")) for d in position_deals)
        commission = sum(number_value(d.get("commission")) for d in position_deals)
        swap = sum(number_value(d.get("swap")) for d in position_deals)
        fee = sum(number_value(d.get("fee")) for d in position_deals)
        net_profit = gross_profit + commission + swap + fee

        open_time = str(entries[0].get("time", ""))
        close_time = str(exits[-1].get("time", ""))

        try:
            opened = datetime.fromisoformat(open_time)
            closed = datetime.fromisoformat(close_time)
            duration_seconds = max(0, int((closed - opened).total_seconds()))
        except (TypeError, ValueError):
            duration_seconds = 0

        outcome = (
            "WIN" if net_profit > 0.0000001
            else "LOSS" if net_profit < -0.0000001
            else "BREAKEVEN"
        )

        normalized_deals = []

        for deal in position_deals:
            raw_direction = str(deal.get("deal_type", "")).upper()
            normalized_deals.append({
                "deal_ticket": integer_value(deal.get("deal_ticket")),
                "entry_type": str(deal.get("entry_type", "")),
                "deal_type": raw_direction if raw_direction in {"BUY", "SELL"} else direction,
                "volume": number_value(deal.get("volume")),
                "price": number_value(deal.get("price")),
                "profit": number_value(deal.get("profit")),
                "commission": number_value(deal.get("commission")),
                "fee": number_value(deal.get("fee")),
            })

        first_entry = directional_entries[0]

        trades.append({
            "trade_id": f"mt5-{position_id}",
            "position_id": position_id,
            "account_login": integer_value(account.get("login")),
            "account_server": str(account.get("server", "")),
            "symbol": str(first_entry.get("symbol", "")),
            "direction": direction,
            "volume": entry_volume,
            "entry_price": weighted_entry,
            "exit_price": weighted_exit,
            "gross_profit": gross_profit,
            "commission": commission,
            "swap": swap,
            "fee": fee,
            "net_profit": net_profit,
            "outcome": outcome,
            "open_time": open_time,
            "close_time": close_time,
            "duration_seconds": duration_seconds,
            "magic": integer_value(first_entry.get("magic")),
            "comment": str(first_entry.get("comment", "")),
            "deals": normalized_deals,
        })

    trades.sort(key=lambda trade: trade["close_time"], reverse=True)
    return trades


@app.post("/api/mt5/history")
async def receive_mt5_history(request: Request):
    global latest_trade_history, history_received_at, history_account

    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="History payload must be an object")

    deals = payload.get("deals")
    account = payload.get("account", {})

    if not isinstance(deals, list):
        raise HTTPException(status_code=400, detail="Deals must be an array")

    if not isinstance(account, dict):
        raise HTTPException(status_code=400, detail="Account must be an object")

    if not all(isinstance(deal, dict) for deal in deals):
        raise HTTPException(status_code=400, detail="Every deal must be an object")

    received_at = datetime.now(timezone.utc).isoformat()

    try:
        history_file.parent.mkdir(parents=True, exist_ok=True)
        temporary_file = history_file.with_suffix(".tmp")
        temporary_file.write_text(json.dumps({
            "received_at": received_at,
            "account": account,
            "deals": deals,
        }, ensure_ascii=False))
        temporary_file.replace(history_file)
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not persist MT5 history: {exc}"
        )

    latest_trade_history = deals
    history_account = account
    history_received_at = received_at

    return {
        "status": "received",
        "received_at": received_at,
        "deal_count": len(deals),
        "closed_position_count": len(
            group_closed_positions(deals, account)
        ),
    }


@app.get("/api/mt5/history")
def get_mt5_history():
    trades = group_closed_positions(
        latest_trade_history,
        history_account,
    )

    return {
        "connected": history_received_at is not None,
        "received_at": history_received_at,
        "account": history_account,
        "deal_count": len(latest_trade_history),
        "count": len(trades),
        "trades": trades,
    }
