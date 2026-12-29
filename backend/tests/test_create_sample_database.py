import os
import subprocess
import sys
from pathlib import Path

from database import ensure_required_database

BACKEND = Path(__file__).resolve().parent.parent


def _run(database: Path) -> subprocess.CompletedProcess[str]:
    # A process of its own, as on the server: the app binds its database path on import.
    return subprocess.run(
        [sys.executable, "-m", "scripts.create_sample_database"],
        cwd=BACKEND,
        env={**os.environ, "M4I_DB_PATH": str(database), "M4I_REQUIRE_DB": "1"},
        capture_output=True,
        text=True,
        check=False,
    )


def test_creates_a_database_the_deployed_app_accepts(tmp_path: Path) -> None:
    database = tmp_path / "M4I.db"

    result = _run(database)

    assert result.returncode == 0, result.stderr
    ensure_required_database(str(database), {"M4I_REQUIRE_DB": "1"})


def test_never_touches_an_existing_file(tmp_path: Path) -> None:
    database = tmp_path / "M4I.db"
    database.write_bytes(b"")

    result = _run(database)

    assert result.returncode != 0
    assert "already exists" in result.stderr
    assert database.read_bytes() == b""
