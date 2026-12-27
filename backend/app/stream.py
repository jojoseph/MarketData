"""Server-Sent Events stream of live prices."""

import asyncio
import json
import signal
import threading
from collections.abc import AsyncIterator, Iterator
from contextlib import contextmanager

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse

from app.market.cache import PriceCache

PUSH_INTERVAL = 0.5  # seconds

router = APIRouter(prefix="/api")


@contextmanager
def end_streams_on_exit(stopping: threading.Event) -> Iterator[None]:
    """Set `stopping` as soon as the server is told to exit.

    Uvicorn waits for open responses before it runs the lifespan shutdown, so an endless
    stream has to learn about the exit from the signal itself.
    """
    if threading.current_thread() is not threading.main_thread():
        yield  # signal handlers can only be set on the main thread (TestClient uses another)
        return

    signals = [signal.SIGINT, signal.SIGTERM]
    if hasattr(signal, "SIGBREAK"):  # Ctrl+Break on Windows
        signals.append(signal.SIGBREAK)
    previous = {sig: signal.getsignal(sig) for sig in signals}

    def handle(sig, frame):
        stopping.set()
        if callable(previous[sig]):
            previous[sig](sig, frame)

    for sig in signals:
        signal.signal(sig, handle)
    try:
        yield
    finally:
        for sig, handler in previous.items():
            signal.signal(sig, handler)


async def price_events(cache: PriceCache, stopping: threading.Event) -> AsyncIterator[str]:
    while not stopping.is_set():
        prices = [quote.to_dict() for quote in cache.quotes()]
        yield f"data: {json.dumps({'prices': prices})}\n\n"
        await asyncio.sleep(PUSH_INTERVAL)


@router.get("/stream/prices")
async def stream_prices(request: Request) -> StreamingResponse:
    # StreamingResponse cancels the generator when the client disconnects.
    state = request.app.state
    return StreamingResponse(
        price_events(state.cache, state.stopping),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
