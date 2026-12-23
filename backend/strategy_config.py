"""Shared persistent strategy configuration for the trading platform."""

import json
import os
from pathlib import Path
from threading import Lock

from fastapi import APIRouter, HTTPException, Request

router = APIRouter()
CONFIG_FILE = Path(__file__).resolve().parent / "data" / "strategy_config.json"
LOCK = Lock()

DEFAULT_CONFIG = {
    "strategy_id": "scalping",
    "name": "EMA Scalp V1",
    "active": False,
    "settings": {
        "profitTargetUsd": 5.0,
        "positionsPerSignal": 1,
        "lotSizeMode": "minimum",
        "customLotSize": None,
    },
}


def read_config():
    with LOCK:
        if not CONFIG_FILE.exists():
            return DEFAULT_CONFIG.copy()

        try:
            saved = json.loads(CONFIG_FILE.read_text())
        except (OSError, json.JSONDecodeError):
            raise HTTPException(
                status_code=500,
                detail="Saved strategy configuration could not be read.",
            )

    if not isinstance(saved, dict):
        raise HTTPException(status_code=500, detail="Invalid saved strategy configuration.")

    result = DEFAULT_CONFIG.copy()
    result.update(saved)
    settings = DEFAULT_CONFIG["settings"].copy()
    settings.update(saved.get("settings", {}))
    result["settings"] = settings
    return result


def write_config(config):
    CONFIG_FILE.parent.mkdir(parents=True, exist_ok=True)
    temporary = CONFIG_FILE.with_suffix(".tmp")

    with LOCK:
        temporary.write_text(json.dumps(config, indent=2) + "\n")
        os.replace(temporary, CONFIG_FILE)


@router.get("/api/strategies/active")
def get_active_strategy():
    return read_config()


@router.put("/api/strategies/active")
async def update_active_strategy(request: Request):
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload.")

    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Request must be a JSON object.")

    current = read_config()
    settings = payload.get("settings", current["settings"])

    if not isinstance(settings, dict):
        raise HTTPException(status_code=422, detail="settings must be an object.")

    try:
        target = float(settings.get("profitTargetUsd", 5))
        positions = int(settings.get("positionsPerSignal", 1))
        lot_mode = settings.get("lotSizeMode", "minimum")
        custom_lot = settings.get("customLotSize")
        custom_lot = None if custom_lot in (None, "") else float(custom_lot)
    except (TypeError, ValueError):
        raise HTTPException(status_code=422, detail="Strategy settings contain invalid numbers.")

    if target <= 0:
        raise HTTPException(status_code=422, detail="Profit target must be greater than zero.")
    if positions < 1 or positions > 20:
        raise HTTPException(status_code=422, detail="Positions per signal must be between 1 and 20.")
    if lot_mode not in ("minimum", "custom"):
        raise HTTPException(status_code=422, detail="Invalid lot size mode.")
    if lot_mode == "custom" and (custom_lot is None or custom_lot <= 0):
        raise HTTPException(status_code=422, detail="A valid custom lot size is required.")

    active = payload.get("active", current["active"])
    if not isinstance(active, bool):
        raise HTTPException(status_code=422, detail="active must be true or false.")

    updated = {
        "strategy_id": "scalping",
        "name": "EMA Scalp V1",
        "active": active,
        "settings": {
            "profitTargetUsd": target,
            "positionsPerSignal": positions,
            "lotSizeMode": lot_mode,
            "customLotSize": custom_lot if lot_mode == "custom" else None,
        },
    }

    write_config(updated)
    return updated
