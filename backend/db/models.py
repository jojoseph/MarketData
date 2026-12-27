from dataclasses import dataclass


@dataclass(frozen=True)
class Position:
    ticker: str
    quantity: float
    avg_cost: float
    updated_at: str


@dataclass(frozen=True)
class Trade:
    id: str
    ticker: str
    side: str
    quantity: float
    price: float
    executed_at: str


@dataclass(frozen=True)
class Snapshot:
    total_value: float
    recorded_at: str


@dataclass(frozen=True)
class ChatMessage:
    id: str
    role: str
    content: str
    actions: dict | None
    created_at: str


class InsufficientCashError(Exception):
    def __init__(self, required: float, available: float):
        super().__init__(f"Trade needs {required:.2f} but only {available:.2f} is available")
        self.required = required
        self.available = available


class InsufficientSharesError(Exception):
    def __init__(self, requested: float, available: float):
        super().__init__(f"Trade needs {requested:g} shares but only {available:g} are held")
        self.requested = requested
        self.available = available
