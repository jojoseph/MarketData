import random

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.market.cache import PriceCache
from app.market.simulator import Simulator
from app.services import TradingService
from db import Database


@pytest.fixture
def db(tmp_path):
    database = Database(tmp_path / "test.db")
    database.init()
    yield database
    database.close()


@pytest.fixture
def cache():
    return PriceCache()


@pytest.fixture
def trading(db, cache):
    """Prices stay at the seed prices unless a test changes them in the cache."""
    service = TradingService(db, cache, Simulator(cache, random.Random(1)))
    service.track_all()
    return service


@pytest.fixture
def static_dir(tmp_path):
    directory = tmp_path / "static"
    directory.mkdir()
    (directory / "index.html").write_text("<h1>home</h1>")
    (tmp_path / "secret.txt").write_text("secret")
    return directory


@pytest.fixture
def client(tmp_path, static_dir, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "client.db"))
    monkeypatch.setenv("STATIC_DIR", str(static_dir))
    monkeypatch.setenv("LLM_MOCK", "true")
    with TestClient(create_app()) as test_client:
        yield test_client
