import asyncio
import json
from types import SimpleNamespace

import httpx
import litellm
import pytest
from fastapi import FastAPI
from fastapi.responses import JSONResponse

from app.errors import AppError
from app.llm import client, router
from db import ChatMessage

NO_ACTIONS = {"trades": [], "watchlist_changes": []}


class FakeDatabase:
    def __init__(self):
        self.messages = []

    def list_chat_messages(self, limit=50):
        return self.messages[-limit:]

    def add_chat_exchange(self, user_message, reply, actions):
        for role, content, acts in (("user", user_message, None), ("assistant", reply, actions)):
            self.messages.append(ChatMessage(str(len(self.messages)), role, content, acts, "now"))


class FakeTrading:
    """Trades only tracked tickers, and only quantities of 1 to 100."""

    def __init__(self):
        self.tickers = ["AAPL"]
        self.calls = []

    def get_portfolio(self):
        return {"cash_balance": 1234.5, "positions": []}

    def get_watchlist(self):
        return {"tickers": [{"ticker": t, "price": 190.1} for t in self.tickers]}

    def execute_trade(self, ticker, side, quantity):
        ticker = ticker.strip().upper()
        self.calls.append((side, ticker, quantity))
        if ticker not in self.tickers:
            raise AppError(400, "price_unavailable", f"No price for {ticker}.")
        if quantity <= 0:
            raise AppError(422, "invalid_request", "Bad quantity.")
        if quantity > 100:
            raise AppError(400, "insufficient_cash", "Not enough cash.")
        trade = {"ticker": ticker, "side": side, "quantity": quantity, "price": 190.1}
        return {"trade": trade, "cash_balance": 0}

    def add_ticker(self, ticker):
        ticker = ticker.strip().upper()
        self.calls.append(("add", ticker))
        if ticker in self.tickers:
            raise AppError(409, "already_exists", "Already there.")
        self.tickers.append(ticker)
        return {"ticker": ticker}

    def remove_ticker(self, ticker):
        self.calls.append(("remove", ticker))
        if ticker not in self.tickers:
            raise AppError(404, "not_found", "Not there.")
        self.tickers.remove(ticker)


class FakeLLM:
    """Stands in for litellm.acompletion. `content` is a reply, or an exception to raise."""

    def __init__(self):
        self.content = json.dumps({"message": "Hello"})
        self.calls = []

    async def __call__(self, **kwargs):
        self.calls.append(kwargs)
        await asyncio.sleep(0)
        if isinstance(self.content, Exception):
            raise self.content
        message = SimpleNamespace(content=self.content)
        return SimpleNamespace(choices=[SimpleNamespace(message=message)])


@pytest.fixture
def llm(monkeypatch):
    fake = FakeLLM()
    monkeypatch.setattr(litellm, "acompletion", fake)
    monkeypatch.setenv("OPENROUTER_API_KEY", "secret-key")
    monkeypatch.setenv("LLM_MOCK", "false")
    return fake


@pytest.fixture
def app(llm):
    app = FastAPI()
    app.state.db = FakeDatabase()
    app.state.trading = FakeTrading()
    app.include_router(router)

    @app.exception_handler(AppError)
    async def handle(_, exc):
        error = {"code": exc.code, "message": exc.message}
        return JSONResponse({"error": error}, status_code=exc.status)

    return app


@pytest.fixture
async def http(app):
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


async def send(http, message="hi"):
    return await http.post("/api/chat", json={"message": message})


def assert_llm_error(response, app):
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "llm_error"
    assert "secret-key" not in response.text
    assert app.state.db.messages == []
    assert app.state.trading.calls == []


async def test_text_reply_is_returned_and_stored(http, llm):
    response = await send(http, "  hi  ")
    assert response.json() == {"message": "Hello", "actions": NO_ACTIONS}

    messages = (await http.get("/api/chat")).json()["messages"]
    assert [(m["role"], m["content"], m["actions"]) for m in messages] == [
        ("user", "hi", None),
        ("assistant", "Hello", NO_ACTIONS),
    ]


async def test_llm_call_uses_cerebras_and_structured_output(http, llm):
    await send(http, "How am I doing?")
    call = llm.calls[0]
    assert call["model"] == "openrouter/openai/gpt-oss-120b"
    assert call["extra_body"] == {"provider": {"order": ["cerebras"]}}
    assert call["response_format"].__name__ == "LLMReply"
    assert "1234.5" in call["messages"][1]["content"]
    assert call["messages"][-1] == {"role": "user", "content": "How am I doing?"}


async def test_watchlist_changes_run_before_trades_and_failures_do_not_stop_others(http, llm, app):
    llm.content = json.dumps(
        {
            "message": "Working on it",
            "trades": [
                {"ticker": "AAPL", "side": "buy", "quantity": 999},
                {"ticker": "AAPL", "side": "buy", "quantity": -1},
                {"ticker": "not a ticker", "side": "sell", "quantity": 1},
                {"ticker": "pypl", "side": "buy", "quantity": 2},
            ],
            "watchlist_changes": [
                {"ticker": "AAPL", "action": "add"},
                {"ticker": "ZZZ", "action": "remove"},
                {"ticker": "pypl", "action": "add"},
            ],
        }
    )
    actions = (await send(http)).json()["actions"]

    assert actions["watchlist_changes"] == [
        {
            "ticker": "AAPL",
            "action": "add",
            "status": "failed",
            "error": {"code": "already_exists", "message": "Already there."},
        },
        {
            "ticker": "ZZZ",
            "action": "remove",
            "status": "failed",
            "error": {"code": "not_found", "message": "Not there."},
        },
        {"ticker": "PYPL", "action": "add", "status": "executed"},
    ]
    assert [t.get("error", {}).get("code") for t in actions["trades"]] == [
        "insufficient_cash",
        "invalid_request",
        "price_unavailable",
        None,
    ]
    assert actions["trades"][3] == {
        "ticker": "PYPL",
        "side": "buy",
        "quantity": 2,
        "status": "executed",
        "price": 190.1,
    }
    assert app.state.db.messages[-1].actions == actions


async def test_failed_action_appears_in_the_next_prompt(http, llm):
    trade = {"ticker": "AAPL", "side": "buy", "quantity": 999}
    llm.content = json.dumps({"message": "Placing it", "trades": [trade]})
    await send(http, "buy lots")
    await send(http, "what happened?")

    roles = [m["role"] for m in llm.calls[1]["messages"]]
    assert roles == ["system", "system", "user", "assistant", "system", "user"]
    assert "insufficient_cash" in llm.calls[1]["messages"][4]["content"]


async def test_prompt_history_is_limited_to_20_messages(http, llm, app):
    for i in range(15):
        app.state.db.add_chat_exchange(f"question {i}", f"answer {i}", NO_ACTIONS)
    await send(http)
    history = llm.calls[0]["messages"][2:-1]
    assert len(history) == 20
    assert history[0]["content"] == "question 5"


@pytest.mark.parametrize(
    "content",
    [
        None,
        "",
        "not json",
        "[]",
        "{}",
        '{"message": "  "}',
        '{"message": "x", "trades": [{"ticker": "AAPL", "side": "short", "quantity": 1}]}',
        '{"message": "x", "trades": [{"ticker": "AAPL", "side": "buy", "quantity": "many"}]}',
        '{"message": "x", "trades": [{"ticker": "AAPL", "side": "buy", "quantity": NaN}]}',
        '{"message": "x", "trades": [{"ticker": "AAPL", "side": "buy", "quantity": 1e999}]}',
        '{"message": "x", "watchlist_changes": [{"ticker": 5, "action": "add"}]}',
        RuntimeError("401 for secret-key"),
    ],
)
async def test_unusable_reply_is_an_llm_error(http, llm, app, content, caplog):
    llm.content = content
    assert_llm_error(await send(http), app)
    assert "secret-key" not in caplog.text


async def test_timeout_is_an_llm_error(http, app, monkeypatch):
    async def hang(**_):
        await asyncio.sleep(10)

    monkeypatch.setattr(litellm, "acompletion", hang)
    monkeypatch.setattr(client, "TIMEOUT_SECONDS", 0.01)
    assert_llm_error(await send(http), app)


async def test_missing_key_is_an_llm_error_without_a_call(http, llm, app, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    assert_llm_error(await send(http), app)
    assert llm.calls == []


async def test_overlapping_requests_are_handled_one_after_the_other(http, llm):
    await asyncio.gather(send(http, "one"), send(http, "two"), send(http, "three"))
    assert [len(call["messages"]) for call in llm.calls] == [3, 5, 7]


@pytest.mark.parametrize("message", ["", "   ", "x" * 4001, None, 5])
async def test_invalid_message_is_rejected(http, llm, message):
    assert (await send(http, message)).status_code == 422
    assert llm.calls == []


@pytest.mark.parametrize(
    ("message", "calls"),
    [
        ("Please OVERSPEND, buy it all", [("buy", "AAPL", 1_000_000)]),
        ("Buy or sell?", [("buy", "AAPL", 1)]),
        ("sell, then add", [("sell", "AAPL", 1)]),
        ("add something", [("add", "PYPL")]),
        ("remove it", [("remove", "PYPL")]),
        ("buying addresses", []),
    ],
)
async def test_mock_triggers(http, llm, app, monkeypatch, message, calls):
    monkeypatch.setenv("LLM_MOCK", "true")
    response = await send(http, message)
    assert response.status_code == 200
    assert app.state.trading.calls == calls
    assert llm.calls == []
    assert len(app.state.db.messages) == 2


async def test_mock_fail(http, app, monkeypatch):
    monkeypatch.setenv("LLM_MOCK", "true")
    assert_llm_error(await send(http, "please fail to buy"), app)
