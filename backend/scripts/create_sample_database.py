"""Create the database with the app's sample data, to try a deployment before the real data moves.

    python -m scripts.create_sample_database

The deployed app refuses to start without a database (``M4I_REQUIRE_DB``), so a trial needs one
made on purpose. Acts on ``M4I_DB_PATH``, and never on a file that already exists.
"""
import asyncio
import os
import sys

from app import app, lifespan
from database import REQUIRE_DB_ENV_VAR, sqlite_file_path


async def _start_once() -> None:
    async with lifespan(app):
        pass


def create_sample_database() -> str:
    """Seed a new database as a first start in development does; return its path."""
    if os.path.lexists(sqlite_file_path):
        sys.exit(f"{sqlite_file_path} already exists; nothing was changed.")
    # Only for this process: the app itself still refuses a missing database.
    os.environ[REQUIRE_DB_ENV_VAR] = "0"
    asyncio.run(_start_once())
    return sqlite_file_path


if __name__ == "__main__":
    print(f"Created {create_sample_database()} with sample data. Don't enter anything you want to keep.")
