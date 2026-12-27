"""Settings from the environment, with the root .env as a fallback."""

import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]

load_dotenv(ROOT / ".env")


def db_path() -> Path:
    return Path(os.environ.get("DB_PATH") or ROOT / "db" / "finally.db")


def static_dir() -> Path:
    if configured := os.environ.get("STATIC_DIR"):
        return Path(configured)
    image_dir = ROOT / "static"
    return image_dir if image_dir.is_dir() else ROOT / "frontend" / "out"
