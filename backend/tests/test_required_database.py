import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import app as app_module
from database import DatabaseMissingError, ensure_required_database

REQUIRED = {"M4I_REQUIRE_DB": "1"}


def _make_database(path: Path, *statements: str) -> str:
    with closing(sqlite3.connect(path)) as connection:
        for statement in statements:
            connection.execute(statement)
        connection.commit()
    return str(path)


@pytest.mark.parametrize("env", [{}, {"M4I_REQUIRE_DB": ""}, {"M4I_REQUIRE_DB": "0"}])
def test_missing_database_is_fine_when_not_required(tmp_path: Path, env: dict[str, str]) -> None:
    ensure_required_database(str(tmp_path / "missing.db"), env)


def test_missing_database_is_refused_and_not_created(tmp_path: Path) -> None:
    path = tmp_path / "missing.db"

    with pytest.raises(DatabaseMissingError, match="No database at .*Refusing to start"):
        ensure_required_database(str(path), REQUIRED)

    assert list(tmp_path.iterdir()) == []


def test_zero_byte_file_is_refused(tmp_path: Path) -> None:
    path = tmp_path / "zero.db"
    path.touch()

    with pytest.raises(DatabaseMissingError, match="not a usable meals4irl database"):
        ensure_required_database(str(path), REQUIRED)

    assert path.stat().st_size == 0


def test_file_that_is_not_a_database_is_refused(tmp_path: Path) -> None:
    path = tmp_path / "text.db"
    path.write_text("not a database, and long enough to have a header " * 10)

    with pytest.raises(DatabaseMissingError, match="not a usable meals4irl database"):
        ensure_required_database(str(path), REQUIRED)


def test_database_without_ingredients_is_refused(tmp_path: Path) -> None:
    path = _make_database(tmp_path / "empty.db", "CREATE TABLE ingredient (id INTEGER)")

    with pytest.raises(DatabaseMissingError, match="is empty"):
        ensure_required_database(path, REQUIRED)


def test_database_with_data_is_accepted(tmp_path: Path) -> None:
    path = _make_database(
        tmp_path / "with space #1.db", "CREATE TABLE ingredient (id INTEGER)", "INSERT INTO ingredient VALUES (1)"
    )

    ensure_required_database(path, REQUIRED)


def test_startup_checks_before_creating_anything(monkeypatch: pytest.MonkeyPatch) -> None:
    created: list[str] = []

    def refuse() -> None:
        raise DatabaseMissingError("refused")

    monkeypatch.setattr(app_module, "ensure_required_database", refuse)
    monkeypatch.setattr(app_module, "create_db_and_tables", lambda: created.append("tables"))

    with pytest.raises(DatabaseMissingError):
        with TestClient(app_module.app):
            pass

    assert created == []
