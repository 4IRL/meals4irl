import sqlite3
from contextlib import closing
from pathlib import Path

import pytest

from scripts.copy_database import copy_database


def _write(path: Path, *names: str) -> None:
    with closing(sqlite3.connect(path)) as connection:
        connection.execute("CREATE TABLE IF NOT EXISTS room (name TEXT)")
        connection.executemany("INSERT INTO room VALUES (?)", [(name,) for name in names])
        connection.commit()


def _names(path: Path) -> list[str]:
    with closing(sqlite3.connect(path)) as connection:
        return [name for (name,) in connection.execute("SELECT name FROM room ORDER BY name")]


@pytest.fixture(name="source")
def source_fixture(tmp_path: Path) -> Path:
    path = tmp_path / "M4I.db"
    _write(path, "Freezer", "Pantry")
    return path


def _files(folder: Path) -> list[str]:
    return sorted(path.name for path in folder.iterdir())


def test_copies_every_row_and_reports_counts(source: Path, tmp_path: Path) -> None:
    destination = tmp_path / "copy.db"

    assert copy_database(str(source), str(destination)) == {"room": 2}

    assert _names(destination) == ["Freezer", "Pantry"]
    assert _files(tmp_path) == ["M4I.db", "copy.db"]


def test_leaves_out_another_connections_uncommitted_rows(source: Path, tmp_path: Path) -> None:
    destination = tmp_path / "copy.db"
    with closing(sqlite3.connect(source)) as writer:
        writer.execute("INSERT INTO room VALUES ('Uncommitted')")
        copy_database(str(source), str(destination))

    assert _names(destination) == ["Freezer", "Pantry"]


def test_never_overwrites_a_database(source: Path, tmp_path: Path) -> None:
    destination = tmp_path / "live.db"
    _write(destination, "Real data")

    with pytest.raises(SystemExit, match="already exists"):
        copy_database(str(source), str(destination))
    with pytest.raises(SystemExit, match="only for .bak"):
        copy_database(str(source), str(destination), replace=True)

    assert _names(destination) == ["Real data"]


def test_replaces_a_backup_only_when_asked(source: Path, tmp_path: Path) -> None:
    backup = tmp_path / "M4I.db.bak"
    _write(backup, "Old")

    with pytest.raises(SystemExit, match="already exists"):
        copy_database(str(source), str(backup))
    copy_database(str(source), str(backup), replace=True)

    assert _names(backup) == ["Freezer", "Pantry"]


@pytest.mark.parametrize(("content", "message"), [(None, "not found"), (b"", "no tables"), (b"junk " * 200, "Could not copy")])
def test_a_bad_source_keeps_the_old_backup(tmp_path: Path, content: bytes | None, message: str) -> None:
    source, backup = tmp_path / "bad.db", tmp_path / "bad.db.bak"
    _write(backup, "Old")
    if content is not None:
        source.write_bytes(content)

    with pytest.raises(SystemExit, match=message):
        copy_database(str(source), str(backup), replace=True)

    assert _names(backup) == ["Old"]
    assert "bad.db.bak.partial" not in _files(tmp_path)


def test_row_count_mismatch_is_refused(source: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    counts = iter([{"room": 3}, {"room": 2}])
    monkeypatch.setattr("scripts.copy_database.table_counts", lambda _connection: next(counts))

    with pytest.raises(SystemExit, match="row counts differ"):
        copy_database(str(source), str(tmp_path / "copy.db"))

    assert _files(tmp_path) == ["M4I.db"]
