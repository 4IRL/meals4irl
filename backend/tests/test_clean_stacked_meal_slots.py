"""Tests for scripts/clean_stacked_meal_slots.py, always on a throwaway database under tmp_path."""
import os
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from sqlmodel import SQLModel, create_engine

import models  # noqa: F401 (registers every table)
from scripts.clean_stacked_meal_slots import delete_stacked_rows, list_stacked_slots, main

# (id, date, mealOfDay, user_id, recipe_id, leftover)
Row = tuple[int, str, str, int, int, int]

SAME_RECIPE_TWICE: list[Row] = [
    (1, "2026-08-24", "Lunch", 1, 1, 0),
    (2, "2026-08-24", "Lunch", 1, 1, 0),
]
# A real swap: the old recipe (2) still sits under the new one (4), picked twice.
SWAP: list[Row] = [
    (3, "2026-08-31", "Dinner", 1, 2, 0),
    (4, "2026-08-31", "Dinner", 2, 2, 0),
    (5, "2026-08-31", "Dinner", 1, 4, 0),
    (6, "2026-08-31", "Dinner", 2, 4, 0),
    (7, "2026-08-31", "Dinner", 1, 4, 0),
]
TWO_LEFTOVERS: list[Row] = [
    (8, "2026-09-02", "Lunch", 1, 2, 1),
    (9, "2026-09-02", "Lunch", 1, 4, 1),
]
LEFTOVER_BESIDE_FRESH: list[Row] = [
    (10, "2026-09-03", "Lunch", 1, 4, 1),
    (11, "2026-09-03", "Lunch", 1, 2, 0),
]
# One row per person, near neighbours of the stacked slots: never touched.
SINGLE_ROWS: list[Row] = [
    (12, "2026-08-24", "Lunch", 2, 1, 0),
    (13, "2026-08-24", "Dinner", 1, 1, 0),
    (14, "2026-08-25", "Lunch", 1, 1, 0),
    (15, "2026-09-05", "Dinner", 1, 2, 0),
    (16, "2026-09-05", "Dinner", 2, 4, 0),
]
ALL_ROWS = SAME_RECIPE_TWICE + SWAP + TWO_LEFTOVERS + LEFTOVER_BESIDE_FRESH + SINGLE_ROWS
DOOMED_IDS = {1, 3, 4, 5, 8}


def _make_database(folder: Path, rows: list[Row]) -> Path:
    db_path = folder / "M4I.db"
    engine = create_engine(f"sqlite:///{db_path}")
    SQLModel.metadata.create_all(engine)
    engine.dispose()
    with closing(sqlite3.connect(db_path)) as connection, connection:
        connection.execute("INSERT INTO recipekind (id, name, color) VALUES (1, 'Main', '#333333')")
        connection.executemany(
            "INSERT INTO recipe (id, title, recipe_kind_id) VALUES (?, ?, 1)",
            [(1, "Lentil Soup"), (2, "Fish Tacos"), (4, "Chili")],
        )
        connection.executemany('INSERT INTO "user" (id, name) VALUES (?, ?)', [(1, "Sam"), (2, "Alex")])
        connection.executemany(
            'INSERT INTO mealplan (id, date, "mealOfDay", user_id, recipe_id, leftover) VALUES (?, ?, ?, ?, ?, ?)',
            rows,
        )
    return db_path


def _back_up(db_path: Path) -> None:
    with (
        closing(sqlite3.connect(db_path)) as source,
        closing(sqlite3.connect(f"{db_path}.bak")) as target,
    ):
        source.backup(target)


def _rows(db_path: Path) -> list[Row]:
    with closing(sqlite3.connect(db_path)) as connection:
        return connection.execute(
            'SELECT id, date, "mealOfDay", user_id, recipe_id, leftover FROM mealplan ORDER BY id'
        ).fetchall()


@pytest.fixture(name="db_path")
def db_path_fixture(tmp_path: Path) -> Path:
    return _make_database(tmp_path, ALL_ROWS)


def test_listing_changes_nothing_and_needs_no_backup(db_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    before = db_path.read_bytes()

    assert list_stacked_slots(str(db_path)) == len(DOOMED_IDS)

    assert db_path.read_bytes() == before
    output = capsys.readouterr().out
    assert "2026-08-31 Dinner, Sam: keep #7 Chili; delete #3 Fish Tacos, #5 Chili" in output
    assert "2026-08-31 Dinner, Alex: keep #6 Chili; delete #4 Fish Tacos" in output
    # Only slots whose kept meal differs from the oldest one, which the grid shows today.
    assert "these cells show another meal once the older rows are gone: 2026-08-31 Dinner, 2026-09-02 Lunch\n" in output
    assert "5 row(s) would be deleted. Nothing was changed" in output


@pytest.mark.parametrize(
    ("rows", "is_listed"),
    [
        # Sam: Soup, Alex: Chili, Sam: Soup again. The cell goes from Sam's Soup to Alex's Chili.
        ([(1, "2026-09-07", "Dinner", 1, 1, 0), (2, "2026-09-07", "Dinner", 2, 4, 0),
          (3, "2026-09-07", "Dinner", 1, 1, 0)], True),
        # Alex's older Chili is the cell before and after, whatever becomes of Sam's rows.
        ([(1, "2026-09-07", "Dinner", 2, 4, 0), (2, "2026-09-07", "Dinner", 1, 1, 0),
          (3, "2026-09-07", "Dinner", 1, 2, 0)], False),
    ],
)
def test_the_cells_that_will_change_are_judged_by_the_whole_slot(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], rows: list[Row], is_listed: bool
) -> None:
    assert list_stacked_slots(str(_make_database(tmp_path, rows))) == 1

    output = capsys.readouterr().out
    assert ("show another meal once the older rows are gone: 2026-09-07 Dinner" in output) is is_listed


def test_delete_keeps_the_newest_row_of_each_stack_and_everything_else(db_path: Path) -> None:
    _back_up(db_path)

    assert delete_stacked_rows(str(db_path)) == len(DOOMED_IDS)

    assert _rows(db_path) == [row for row in ALL_ROWS if row[0] not in DOOMED_IDS]


def test_a_leftover_beside_a_fresh_meal_is_reported_and_kept(
    db_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _back_up(db_path)

    delete_stacked_rows(str(db_path))

    assert set(LEFTOVER_BESIDE_FRESH) <= set(_rows(db_path))
    output = capsys.readouterr().out
    assert "Left alone, a leftover beside a fresh meal" in output
    assert "2026-09-03 Lunch, Sam: #10 Chili (leftover), #11 Fish Tacos" in output


def test_a_second_delete_changes_nothing_and_needs_no_fresh_backup(
    db_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _back_up(db_path)
    delete_stacked_rows(str(db_path))
    after_first = db_path.read_bytes()
    Path(f"{db_path}.bak").unlink()

    assert delete_stacked_rows(str(db_path)) == 0

    assert db_path.read_bytes() == after_first
    assert "Nothing to delete." in capsys.readouterr().out


def test_delete_refuses_without_a_backup(db_path: Path) -> None:
    with pytest.raises(SystemExit, match="bak not found"):
        delete_stacked_rows(str(db_path))
    assert _rows(db_path) == sorted(ALL_ROWS)


def test_delete_refuses_a_backup_older_than_the_database(db_path: Path) -> None:
    _back_up(db_path)
    os.utime(f"{db_path}.bak", (1, 1))

    with pytest.raises(SystemExit, match="is older than"):
        delete_stacked_rows(str(db_path))
    assert _rows(db_path) == sorted(ALL_ROWS)


def test_delete_refuses_a_newer_backup_that_misses_a_doomed_row(db_path: Path) -> None:
    _back_up(db_path)
    with closing(sqlite3.connect(f"{db_path}.bak")) as backup, backup:
        backup.execute("UPDATE mealplan SET recipe_id = 1 WHERE id = 3")

    with pytest.raises(SystemExit, match="does not hold #3 Fish Tacos"):
        delete_stacked_rows(str(db_path))
    assert _rows(db_path) == sorted(ALL_ROWS)


def test_delete_refuses_a_backup_that_is_not_a_full_copy(db_path: Path) -> None:
    with closing(sqlite3.connect(db_path)) as source:
        doomed_only = [row for row in _rows(db_path) if row[0] in DOOMED_IDS]
        ddl = source.execute("SELECT sql FROM sqlite_master WHERE name = 'mealplan'").fetchone()[0]
    with closing(sqlite3.connect(f"{db_path}.bak")) as backup, backup:
        backup.execute(ddl)
        backup.executemany(
            'INSERT INTO mealplan (id, date, "mealOfDay", user_id, recipe_id, leftover) VALUES (?, ?, ?, ?, ?, ?)',
            doomed_only,
        )

    with pytest.raises(SystemExit, match="is not a full copy"):
        delete_stacked_rows(str(db_path))
    assert _rows(db_path) == sorted(ALL_ROWS)


@pytest.mark.parametrize("link", [os.symlink, os.link])
def test_delete_refuses_a_backup_that_is_the_live_file(db_path: Path, link) -> None:
    link(db_path, f"{db_path}.bak")

    with pytest.raises(SystemExit, match="is the live database itself"):
        delete_stacked_rows(str(db_path))
    assert _rows(db_path) == sorted(ALL_ROWS)


def test_a_failure_halfway_deletes_nothing(db_path: Path) -> None:
    with closing(sqlite3.connect(db_path)) as connection, connection:
        connection.execute(
            "CREATE TRIGGER stop_at_5 BEFORE DELETE ON mealplan WHEN OLD.id = 5 "
            "BEGIN SELECT RAISE(ABORT, 'disk trouble'); END"
        )
    _back_up(db_path)

    with pytest.raises(sqlite3.Error, match="disk trouble"):
        delete_stacked_rows(str(db_path))
    assert _rows(db_path) == sorted(ALL_ROWS)


def test_a_table_from_before_leftovers_is_refused(tmp_path: Path) -> None:
    db_path = tmp_path / "M4I.db"
    with closing(sqlite3.connect(db_path)) as connection, connection:
        connection.execute(
            'CREATE TABLE mealplan (id INTEGER, date DATE, "mealOfDay" VARCHAR, user_id INTEGER, recipe_id INTEGER)'
        )
    with pytest.raises(SystemExit, match="rebuild_recipe_mealplan_tables"):
        list_stacked_slots(str(db_path))


def test_only_the_delete_flag_deletes(db_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("M4I_DB_PATH", str(db_path))
    _back_up(db_path)

    main([])
    assert _rows(db_path) == sorted(ALL_ROWS)
    with pytest.raises(SystemExit):
        main(["--yes"])
    assert _rows(db_path) == sorted(ALL_ROWS)

    main(["--delete"])
    assert len(_rows(db_path)) == len(ALL_ROWS) - len(DOOMED_IDS)
