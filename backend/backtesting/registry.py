"""Trusted in-process strategy registry."""

_STRATEGIES = {}


def register_strategy(strategy_id, factory, replace=False):
    strategy_id = strategy_id.strip()

    if not strategy_id:
        raise ValueError("strategy_id cannot be empty")
    if not callable(factory):
        raise TypeError("factory must be callable")
    if strategy_id in _STRATEGIES and not replace:
        raise ValueError(f"Strategy already registered: {strategy_id}")

    _STRATEGIES[strategy_id] = factory


def unregister_strategy(strategy_id):
    _STRATEGIES.pop(strategy_id, None)


def get_strategy_factory(strategy_id):
    return _STRATEGIES.get(strategy_id)


def registered_strategy_ids():
    return tuple(sorted(_STRATEGIES))


# Built-in strategy registrations.
from .ema_scalp import EmaScalpV1Strategy

if get_strategy_factory("scalping") is None:
    register_strategy("scalping", EmaScalpV1Strategy)
