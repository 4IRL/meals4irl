import os
import subprocess
import sys
from pathlib import Path

import pytest

from database import BASE_DIR, resolve_sqlite_path

BACKEND_DIR = Path(__file__).resolve().parents[1]


def test_default_path_is_m4i_db_when_unset() -> None:
    assert resolve_sqlite_path({}) == os.path.join(BASE_DIR, "M4I.db")


def test_blank_value_falls_back_to_default() -> None:
    assert resolve_sqlite_path({"M4I_DB_PATH": "   "}) == os.path.join(BASE_DIR, "M4I.db")


def test_override_is_used_and_made_absolute(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.chdir(tmp_path)

    assert resolve_sqlite_path({"M4I_DB_PATH": "e2e.db"}) == str(tmp_path / "e2e.db")

    absolute_path = str(tmp_path / "elsewhere" / "absolute.db")
    assert resolve_sqlite_path({"M4I_DB_PATH": absolute_path}) == absolute_path


def test_module_import_honours_env(tmp_path: Path) -> None:
    override_path = tmp_path / "x.db"
    command = [sys.executable, "-c", "import database; print(database.sqlite_file_path)"]
    environment = {**os.environ, "PYTHONPATH": str(BACKEND_DIR), "M4I_DB_PATH": str(override_path)}

    override_run = subprocess.run(command, cwd=BACKEND_DIR, env=environment, capture_output=True, text=True)

    assert override_run.returncode == 0, override_run.stderr
    assert override_run.stdout.strip() == str(override_path)
    # Importing only builds a lazy engine, so the override file is never created.
    assert not override_path.exists()

    environment.pop("M4I_DB_PATH", None)
    default_run = subprocess.run(command, cwd=BACKEND_DIR, env=environment, capture_output=True, text=True)

    assert default_run.returncode == 0, default_run.stderr
    assert default_run.stdout.strip() == str(BACKEND_DIR / "M4I.db")
