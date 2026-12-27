"""FastAPI application: REST API, price stream and static frontend."""

import asyncio
import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app import config
from app.errors import AppError, register_error_handlers
from app.llm import router as chat_router
from app.market.cache import PriceCache
from app.market.simulator import Simulator
from app.routes import router as api_router
from app.services import TradingService
from app.stream import end_streams_on_exit
from app.stream import router as stream_router
from db import Database

SNAPSHOT_INTERVAL = 30  # seconds

logger = logging.getLogger(__name__)


async def record_snapshots(trading: TradingService) -> None:
    while True:
        try:
            trading.record_snapshot()
        except Exception:
            logger.exception("Could not record a portfolio snapshot")
        await asyncio.sleep(SNAPSHOT_INTERVAL)


@asynccontextmanager
async def lifespan(app: FastAPI):
    db = Database(config.db_path())
    db.init()
    cache = PriceCache()
    source = Simulator(cache)
    trading = TradingService(db, cache, source)
    trading.track_all()

    app.state.db = db
    app.state.cache = cache
    app.state.trading = trading
    app.state.stopping = threading.Event()

    tasks = [asyncio.create_task(source.run()), asyncio.create_task(record_snapshots(trading))]
    try:
        with end_streams_on_exit(app.state.stopping):
            yield
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        db.close()


def create_app() -> FastAPI:
    app = FastAPI(title="Market Data", lifespan=lifespan)
    register_error_handlers(app)
    app.include_router(api_router)
    app.include_router(stream_router)
    app.include_router(chat_router)

    # Keeps unknown API paths away from the static files below.
    @app.api_route(
        "/api/{path:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        include_in_schema=False,
    )
    async def unknown_api_path(path: str) -> None:
        raise AppError(404, "not_found", f"/api/{path} does not exist.")

    static_dir = config.static_dir()
    if static_dir.is_dir():
        app.mount("/", StaticFiles(directory=static_dir, html=True))
    else:
        logger.warning("No frontend build at %s; serving the API only", static_dir)
    return app


app = create_app()
