import asyncio

from app import main


async def test_snapshots_continue_after_a_failure(monkeypatch):
    monkeypatch.setattr(main, "SNAPSHOT_INTERVAL", 0.01)
    calls = []

    class Trading:
        def record_snapshot(self):
            calls.append(1)
            if len(calls) == 1:
                raise RuntimeError("database is locked")

    task = asyncio.create_task(main.record_snapshots(Trading()))
    await asyncio.sleep(0.2)
    task.cancel()
    assert len(calls) > 2
