from datetime import UTC, datetime


def to_iso(epoch_seconds: float) -> str:
    """Format as ISO 8601 UTC with milliseconds, e.g. 2026-12-27T10:15:30.500Z."""
    moment = datetime.fromtimestamp(epoch_seconds, UTC)
    return moment.isoformat(timespec="milliseconds").replace("+00:00", "Z")
