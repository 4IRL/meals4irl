"""Tests for scripts/rebuild_recipe_mealplan_tables.py against a hand-built copy of the live DB.

Never touches the real M4I.db: every test builds its own SQLite file under pytest's tmp_path
from the live recipe and mealplan DDL (read 2026-10-21) and runs the script against it.
"""
import os
import shutil
import sqlite3
import subprocess
import sys
from contextlib import closing
from pathlib import Path

import pytest
from sqlmodel import SQLModel, create_engine

from scripts.rebuild_recipe_mealplan_tables import (
    main,
    rebuild_recipe_mealplan_tables,
    recipe_mealplan_rebuild_state,
)

BACKEND_DIR = Path(__file__).resolve().parents[1]

LIVE_RECIPE_DDL = (
    "CREATE TABLE recipe (\n\ttitle VARCHAR NOT NULL, \n\t\"lastAssigned\" DATE, \n\tnotes VARCHAR, "
    "\n\trecipe_kind_id INTEGER NOT NULL, \n\tid INTEGER NOT NULL, \n\tPRIMARY KEY (id), "
    "\n\tFOREIGN KEY(recipe_kind_id) REFERENCES recipekind (id)\n)"
)
LIVE_MEALPLAN_DDL = (
    "CREATE TABLE mealplan (\n\tdate DATE NOT NULL, \n\t\"mealOfDay\" VARCHAR NOT NULL, "
    "\n\tuser_id INTEGER NOT NULL, \n\trecipe_id INTEGER NOT NULL, \n\tid INTEGER NOT NULL, "
    "\n\tPRIMARY KEY (id), \n\tFOREIGN KEY(user_id) REFERENCES user (id), "
    "\n\tFOREIGN KEY(recipe_id) REFERENCES recipe (id)\n)"
)
# A pre-F29 database built by create_all on main has UNIQUE (title) (and its autoindex).
MAIN_ERA_RECIPE_DDL = LIVE_RECIPE_DDL.replace(
    ", \n\tFOREIGN KEY", ", \n\tUNIQUE (title), \n\tFOREIGN KEY", 1
)

LEGACY_SCHEMA = [
    "CREATE TABLE recipekind (name VARCHAR NOT NULL, color VARCHAR, id INTEGER NOT NULL, PRIMARY KEY (id))",
    "CREATE TABLE user (name VARCHAR NOT NULL, id INTEGER NOT NULL, PRIMARY KEY (id))",
    "CREATE TABLE ingredient (name VARCHAR NOT NULL, id INTEGER NOT NULL, PRIMARY KEY (id))",
    LIVE_RECIPE_DDL,
    LIVE_MEALPLAN_DDL,
    "CREATE TABLE recipeingredientlink (recipe_id INTEGER NOT NULL, ingredient_id INTEGER NOT NULL, id INTEGER NOT NULL, PRIMARY KEY (id), FOREIGN KEY(recipe_id) REFERENCES recipe (id), FOREIGN KEY(ingredient_id) REFERENCES ingredient (id))",
    "CREATE TABLE recipeinstruction (recipe_id INTEGER NOT NULL, id INTEGER NOT NULL, PRIMARY KEY (id), FOREIGN KEY(recipe_id) REFERENCES recipe (id))",
]
# recipe and mealplan are the live DDL verbatim (read 2026-10-21); recipekind, user, ingredient
# and the two child tables only need to be FK-compatible.

RECIPE_LEGACY_SELECT = 'SELECT id, title, "lastAssigned", notes, recipe_kind_id FROM recipe ORDER BY id'
MEALPLAN_LEGACY_SELECT = 'SELECT id, date, "mealOfDay", user_id, recipe_id FROM mealplan ORDER BY id'
RECIPE_ROWS = [
    (1, "Beef Chili", "2026-10-01", "spicy", 1),
    (2, "Pancakes", None, None, 2),
    (5, "Garden Salad", "2026-09-15", None, 1),
]
MEALPLAN_ROWS = [
    (1, "2026-10-19", "dinner", 1, 1),
    (2, "2026-10-20", "lunch", 2, 2),
    (3, "2026-10-21", "dinner", 1, 5),
    (4, "2026-10-22", "breakfast", 2, 2),
]


def _build_db(path: Path, schema: list[str]) -> str:
    with closing(sqlite3.connect(path)) as conn:
        for statement in schema:
            conn.execute(statement)
        conn.execute("INSERT INTO recipekind (id, name, color) VALUES (1, 'Dinner', '#f00'), (2, 'Breakfast', NULL)")
        conn.execute("INSERT INTO user (id, name) VALUES (1, 'Rehan'), (2, 'Guest')")
        conn.execute("INSERT INTO ingredient (id, name) VALUES (1, 'beef')")
        conn.executemany(
            'INSERT INTO recipe (id, title, "lastAssigned", notes, recipe_kind_id) VALUES (?, ?, ?, ?, ?)',
            RECIPE_ROWS,
        )
        conn.executemany(
            'INSERT INTO mealplan (id, date, "mealOfDay", user_id, recipe_id) VALUES (?, ?, ?, ?, ?)',
            MEALPLAN_ROWS,
        )
        conn.execute("INSERT INTO recipeingredientlink (id, recipe_id, ingredient_id) VALUES (1, 1, 1)")
        conn.execute("INSERT INTO recipeinstruction (id, recipe_id) VALUES (1, 1)")
        conn.commit()
    return str(path)


@pytest.fixture(name="live_like_db")
def live_like_db_fixture(tmp_path: Path) -> str:
    return _build_db(tmp_path / "legacy.db", LEGACY_SCHEMA)


def _query(db_path: str, sql: str, parameters: tuple = ()) -> list[tuple]:
    with closing(sqlite3.connect(db_path)) as conn:
        return conn.execute(sql, parameters).fetchall()


def _execute_with_foreign_keys_off(db_path: str, *statements: str) -> None:
    with closing(sqlite3.connect(db_path)) as conn:
        conn.execute("PRAGMA foreign_keys = OFF")
        for statement in statements:
            conn.execute(statement)
        conn.commit()


def _online_copy(source: str, destination: Path) -> None:
    with closing(sqlite3.connect(source)) as source_conn, closing(sqlite3.connect(destination)) as copy_conn:
        source_conn.backup(copy_conn)


def _take_fresh_backup(db_path: str) -> None:
    """Online-copy ``db_path`` to ``<db_path>.bak`` and pin the backup's mtime to at least the DB's.

    The backup gate rejects a ``.bak`` older than the DB. Filesystem timestamps (seen on WSL2)
    can occasionally leave a just-written backup a hair older than its source, which made tests
    exit at the gate instead of reaching the behavior under test.
    """
    backup_path = f"{db_path}.bak"
    _online_copy(db_path, Path(backup_path))
    fresh_mtime = max(os.path.getmtime(db_path), os.path.getmtime(backup_path))
    os.utime(backup_path, (fresh_mtime, fresh_mtime))


def _backed_up_rebuild(db_path: str) -> bool:
    """Take a fresh ``<db_path>.bak`` (the gate rebuild_recipe_mealplan_tables enforces), then rebuild."""
    _take_fresh_backup(db_path)
    return rebuild_recipe_mealplan_tables(db_path)


def _snapshot(db_path: str) -> tuple[list[tuple], ...]:
    """Every schema object plus all recipe, mealplan and child rows, for unchanged-state checks."""
    schema = _query(db_path, "SELECT type, name, sql FROM sqlite_master ORDER BY name")
    table_rows = tuple(
        _query(db_path, f"SELECT * FROM {table} ORDER BY id")
        for table in ("recipe", "mealplan", "recipeingredientlink", "recipeinstruction")
    )
    return (schema, *table_rows)


def _assert_aborts_unchanged(db_path: str, match: str) -> None:
    before = _snapshot(db_path)

    with pytest.raises(RuntimeError, match=match):
        _backed_up_rebuild(db_path)

    assert _snapshot(db_path) == before


def _columns(db_path: str, table: str) -> list[tuple]:
    return [(row[1], row[2], row[3], row[5]) for row in _query(db_path, f"PRAGMA table_info({table})")]


def _unique_title_index(db_path: str) -> list[tuple]:
    """(name, unique) of each recipe index, plus the indexed columns of each."""
    return [
        (row[1], row[2], [info[2] for info in _query(db_path, f"PRAGMA index_info({row[1]})")])
        for row in _query(db_path, "PRAGMA index_list(recipe)")
    ]


def test_rebuild_adds_columns_and_unique_title(live_like_db: str):
    assert _backed_up_rebuild(live_like_db) is True

    recipe_columns = {row[0]: row for row in _columns(live_like_db, "recipe")}
    mealplan_columns = {row[0]: row for row in _columns(live_like_db, "mealplan")}
    assert recipe_columns["abbreviation"] == ("abbreviation", "VARCHAR", 0, 0)
    assert mealplan_columns["leftover"] == ("leftover", "BOOLEAN", 1, 0)
    assert _unique_title_index(live_like_db) == [("sqlite_autoindex_recipe_1", 1, ["title"])]


def test_rebuild_preserves_rows_ids_and_values(live_like_db: str):
    recipes_before = _query(live_like_db, RECIPE_LEGACY_SELECT)
    meal_plans_before = _query(live_like_db, MEALPLAN_LEGACY_SELECT)

    _backed_up_rebuild(live_like_db)

    assert _query(live_like_db, RECIPE_LEGACY_SELECT) == recipes_before == RECIPE_ROWS
    assert _query(live_like_db, MEALPLAN_LEGACY_SELECT) == meal_plans_before == MEALPLAN_ROWS
    assert _query(live_like_db, "SELECT DISTINCT abbreviation FROM recipe") == [(None,)]
    assert _query(live_like_db, "SELECT DISTINCT leftover FROM mealplan") == [(0,)]


def test_rebuild_frozen_shape(live_like_db: str):
    _backed_up_rebuild(live_like_db)

    assert _columns(live_like_db, "recipe") == [
        ("title", "VARCHAR", 1, 0),
        ("lastAssigned", "DATE", 0, 0),
        ("notes", "VARCHAR", 0, 0),
        ("recipe_kind_id", "INTEGER", 1, 0),
        ("abbreviation", "VARCHAR", 0, 0),
        ("id", "INTEGER", 1, 1),
    ]
    assert _columns(live_like_db, "mealplan") == [
        ("date", "DATE", 1, 0),
        ("mealOfDay", "VARCHAR", 1, 0),
        ("user_id", "INTEGER", 1, 0),
        ("recipe_id", "INTEGER", 1, 0),
        ("leftover", "BOOLEAN", 1, 0),
        ("id", "INTEGER", 1, 1),
    ]
    assert {(row[3], row[2], row[4]) for row in _query(live_like_db, "PRAGMA foreign_key_list(recipe)")} == {
        ("recipe_kind_id", "recipekind", "id"),
    }
    assert {(row[3], row[2], row[4]) for row in _query(live_like_db, "PRAGMA foreign_key_list(mealplan)")} == {
        ("user_id", "user", "id"),
        ("recipe_id", "recipe", "id"),
    }
    assert _query(
        live_like_db, "SELECT name FROM sqlite_master WHERE name IN ('recipe_new', 'mealplan_new')"
    ) == []
    with closing(sqlite3.connect(live_like_db)) as conn, pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO recipe (title, recipe_kind_id, id) VALUES ('Beef Chili', 1, 50)")


def test_rebuild_keeps_child_fks_working(live_like_db: str):
    links_before = _query(live_like_db, "SELECT * FROM recipeingredientlink ORDER BY id")
    instructions_before = _query(live_like_db, "SELECT * FROM recipeinstruction ORDER BY id")

    _backed_up_rebuild(live_like_db)

    assert _query(live_like_db, "SELECT * FROM recipeingredientlink ORDER BY id") == links_before
    assert _query(live_like_db, "SELECT * FROM recipeinstruction ORDER BY id") == instructions_before
    assert _query(live_like_db, "PRAGMA foreign_key_check") == []
    with closing(sqlite3.connect(live_like_db)) as conn:
        conn.execute("PRAGMA foreign_keys = ON")
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute("INSERT INTO recipeinstruction (id, recipe_id) VALUES (50, 99)")


def test_rebuild_second_run_is_noop_and_needs_no_backup(live_like_db: str):
    _backed_up_rebuild(live_like_db)
    after_first_run = _snapshot(live_like_db)
    os.remove(f"{live_like_db}.bak")

    assert rebuild_recipe_mealplan_tables(live_like_db) is False

    assert _snapshot(live_like_db) == after_first_run


def test_rebuild_merges_duplicate_titles(live_like_db: str, capsys: pytest.CaptureFixture[str]):
    _execute_with_foreign_keys_off(
        live_like_db,
        "INSERT INTO recipe (id, title, recipe_kind_id) VALUES (7, 'Beef Chili', 2)",
        "INSERT INTO mealplan (id, date, \"mealOfDay\", user_id, recipe_id) VALUES (5, '2026-10-23', 'dinner', 1, 7)",
        "INSERT INTO recipeingredientlink (id, recipe_id, ingredient_id) VALUES (2, 7, 1)",
        "INSERT INTO recipeinstruction (id, recipe_id) VALUES (2, 7)",
    )
    recipe_one_before = _query(live_like_db, 'SELECT title, "lastAssigned", notes, recipe_kind_id FROM recipe WHERE id = 1')
    capsys.readouterr()

    assert _backed_up_rebuild(live_like_db) is True

    output = capsys.readouterr().out
    assert [row[0] for row in _query(live_like_db, "SELECT id FROM recipe ORDER BY id")] == [1, 2, 5]
    assert _query(live_like_db, 'SELECT title, "lastAssigned", notes, recipe_kind_id FROM recipe WHERE id = 1') == recipe_one_before
    assert _query(live_like_db, "SELECT recipe_id FROM mealplan WHERE id = 5") == [(1,)]
    assert _query(live_like_db, "SELECT * FROM recipeingredientlink ORDER BY id") == [(1, 1, 1)]
    assert _query(live_like_db, "SELECT * FROM recipeinstruction ORDER BY id") == [(1, 1)]
    assert _query(live_like_db, "PRAGMA foreign_key_check") == []
    assert "merged duplicate titles" in output
    assert "'Beef Chili': kept 1, dropped [7]" in output
    assert "rebuilt (3 recipes, 5 meal plans copied)" in output


def test_rebuild_merge_deletes_substitute_rows_of_dropped_links(
    live_like_db: str, capsys: pytest.CaptureFixture[str]
):
    """With F8's table present, the merge removes the dropped links' substitute rows itself
    (foreign_keys is OFF, so ON DELETE CASCADE cannot), and keeps the keeper's."""
    _execute_with_foreign_keys_off(
        live_like_db,
        "CREATE TABLE recipeingredientsubstitute (recipe_ingredient_id INTEGER NOT NULL, "
        "substitute_id INTEGER NOT NULL, PRIMARY KEY (recipe_ingredient_id, substitute_id), "
        "FOREIGN KEY(recipe_ingredient_id) REFERENCES recipeingredientlink (id) ON DELETE CASCADE, "
        "FOREIGN KEY(substitute_id) REFERENCES ingredient (id) ON DELETE CASCADE)",
        "INSERT INTO ingredient (id, name) VALUES (2, 'turkey'), (3, 'lentils')",
        "INSERT INTO recipe (id, title, recipe_kind_id) VALUES (7, 'Beef Chili', 2)",
        "INSERT INTO recipeingredientlink (id, recipe_id, ingredient_id) VALUES (2, 7, 1)",
        "INSERT INTO recipeingredientsubstitute (recipe_ingredient_id, substitute_id) VALUES "
        "(1, 2), (2, 2), (2, 3)",
    )
    capsys.readouterr()

    assert _backed_up_rebuild(live_like_db) is True

    output = capsys.readouterr().out
    assert _query(live_like_db, "SELECT * FROM recipeingredientlink ORDER BY id") == [(1, 1, 1)]
    assert _query(
        live_like_db, "SELECT * FROM recipeingredientsubstitute ORDER BY recipe_ingredient_id"
    ) == [(1, 2)]
    assert _query(live_like_db, "PRAGMA foreign_key_check") == []
    assert (
        "recipeingredientsubstitute: deleted 2 substitute rows of the merged duplicates' "
        "ingredient links" in output
    )


def test_rebuild_merges_several_duplicate_groups(live_like_db: str, capsys: pytest.CaptureFixture[str]):
    _execute_with_foreign_keys_off(
        live_like_db,
        "INSERT INTO recipe (id, title, recipe_kind_id) VALUES "
        "(7, 'Beef Chili', 1), (8, 'Beef Chili', 1), (9, 'Beef Chili', 2), (10, 'Pancakes', 2)",
        "INSERT INTO mealplan (id, date, \"mealOfDay\", user_id, recipe_id) VALUES "
        "(5, '2026-10-23', 'dinner', 1, 9), (6, '2026-10-24', 'breakfast', 2, 10)",
        "INSERT INTO recipeingredientlink (id, recipe_id, ingredient_id) VALUES (2, 8, 1), (3, 10, 1)",
        "INSERT INTO recipeinstruction (id, recipe_id) VALUES (2, 9), (3, 10)",
    )
    capsys.readouterr()

    assert _backed_up_rebuild(live_like_db) is True

    output = capsys.readouterr().out
    assert [row[0] for row in _query(live_like_db, "SELECT id FROM recipe ORDER BY id")] == [1, 2, 5]
    assert _query(live_like_db, "SELECT id, recipe_id FROM mealplan WHERE id IN (5, 6) ORDER BY id") == [
        (5, 1),
        (6, 2),
    ]
    assert _query(live_like_db, "SELECT * FROM recipeingredientlink ORDER BY id") == [(1, 1, 1)]
    assert _query(live_like_db, "SELECT * FROM recipeinstruction ORDER BY id") == [(1, 1)]
    assert _query(live_like_db, "PRAGMA foreign_key_check") == []
    assert "'Beef Chili': kept 1, dropped [7, 8, 9]" in output
    assert "'Pancakes': kept 2, dropped [10]" in output
    assert "rebuilt (3 recipes, 6 meal plans copied)" in output


def test_rebuild_aborts_and_rolls_back_on_fk_violation(live_like_db: str):
    _execute_with_foreign_keys_off(
        live_like_db,
        "INSERT INTO mealplan (id, date, \"mealOfDay\", user_id, recipe_id) VALUES (5, '2026-10-23', 'dinner', 1, 99)",
    )

    _assert_aborts_unchanged(live_like_db, "foreign_key_check")


def test_rebuild_refuses_partial_state(live_like_db: str, tmp_path: Path):
    other_db = tmp_path / "partial_mealplan.db"
    _online_copy(live_like_db, other_db)
    for db_path, statement in (
        (live_like_db, "ALTER TABLE recipe ADD COLUMN abbreviation VARCHAR"),
        (str(other_db), "ALTER TABLE mealplan ADD COLUMN leftover BOOLEAN NOT NULL DEFAULT 0"),
    ):
        _execute_with_foreign_keys_off(db_path, statement)
        before = _snapshot(db_path)

        with pytest.raises(RuntimeError, match="partial"):
            rebuild_recipe_mealplan_tables(db_path)

        assert _snapshot(db_path) == before


def test_rebuild_drops_extra_column(live_like_db: str, capsys: pytest.CaptureFixture[str]):
    _execute_with_foreign_keys_off(
        live_like_db,
        "ALTER TABLE recipe ADD COLUMN servings INTEGER",
        "ALTER TABLE mealplan ADD COLUMN note VARCHAR",
    )
    capsys.readouterr()

    assert _backed_up_rebuild(live_like_db) is True

    output = capsys.readouterr().out
    assert "servings" not in {row[0] for row in _columns(live_like_db, "recipe")}
    assert "note" not in {row[0] for row in _columns(live_like_db, "mealplan")}
    assert "dropped columns" in output
    assert "recipe.servings" in output
    assert "mealplan.note" in output


def test_rebuild_drops_stray_index_and_trigger(live_like_db: str, capsys: pytest.CaptureFixture[str]):
    stray_names = ("ix_mealplan_date", "ix_recipe_notes", "trg_recipe_touch")
    _execute_with_foreign_keys_off(
        live_like_db,
        "CREATE INDEX ix_mealplan_date ON mealplan (date)",
        "CREATE INDEX ix_recipe_notes ON recipe (notes)",
        "CREATE TRIGGER trg_recipe_touch AFTER UPDATE ON recipe BEGIN SELECT 1; END",
    )
    capsys.readouterr()

    assert _backed_up_rebuild(live_like_db) is True

    output = capsys.readouterr().out
    placeholders = ", ".join("?" for _ in stray_names)
    assert _query(live_like_db, f"SELECT name FROM sqlite_master WHERE name IN ({placeholders})", stray_names) == []
    assert "dropped indexes/triggers" in output
    for name in stray_names:
        assert name in output


def test_rebuild_drops_stray_trigger_before_merge(live_like_db: str, capsys: pytest.CaptureFixture[str]):
    """dd-261021-031: a stray mealplan trigger is dropped before the merge's repoint UPDATE runs.

    The trigger writes to an uncounted table, so only dropping it first keeps that table empty.
    Its name holds a double quote, to prove the DROP quotes and escapes identifiers.
    """
    trigger_name = 'trg_mealplan"audit'
    _execute_with_foreign_keys_off(
        live_like_db,
        "CREATE TABLE audit_log (x)",
        'CREATE TRIGGER "trg_mealplan""audit" AFTER UPDATE ON mealplan '
        "BEGIN INSERT INTO audit_log (x) VALUES (NEW.id); END",
        "INSERT INTO recipe (id, title, recipe_kind_id) VALUES (7, 'Beef Chili', 2)",
        "INSERT INTO mealplan (id, date, \"mealOfDay\", user_id, recipe_id) VALUES (5, '2026-10-23', 'dinner', 1, 7)",
    )
    capsys.readouterr()

    assert _backed_up_rebuild(live_like_db) is True

    output = capsys.readouterr().out
    assert _query(live_like_db, "SELECT * FROM audit_log") == []
    assert _query(live_like_db, "SELECT name FROM sqlite_master WHERE type = 'trigger'") == []
    assert _query(live_like_db, "SELECT recipe_id FROM mealplan WHERE id = 5") == [(1,)]
    assert f"dropped indexes/triggers {[trigger_name]}" in output
    assert "'Beef Chili': kept 1, dropped [7]" in output


def test_rebuild_drops_stray_unique_index_before_repoint(live_like_db: str, capsys: pytest.CaptureFixture[str]):
    """dd-261021-031: a stray unique index that the repoint would violate is dropped first.

    Mealplan 4 is removed so every recipe has at most one meal plan and the index can be built;
    keeper 1 (mealplan 1) and duplicate 7 (mealplan 5) then collide on the repoint.
    """
    _execute_with_foreign_keys_off(
        live_like_db,
        "DELETE FROM mealplan WHERE id = 4",
        "INSERT INTO recipe (id, title, recipe_kind_id) VALUES (7, 'Beef Chili', 2)",
        "INSERT INTO mealplan (id, date, \"mealOfDay\", user_id, recipe_id) VALUES (5, '2026-10-23', 'dinner', 1, 7)",
        "CREATE UNIQUE INDEX ux_mealplan_recipe ON mealplan (recipe_id)",
    )
    capsys.readouterr()

    assert _backed_up_rebuild(live_like_db) is True

    output = capsys.readouterr().out
    assert _query(live_like_db, "SELECT name FROM sqlite_master WHERE name = 'ux_mealplan_recipe'") == []
    assert _query(live_like_db, "SELECT id FROM mealplan WHERE recipe_id = 1 ORDER BY id") == [(1,), (5,)]
    assert "dropped indexes/triggers ['ux_mealplan_recipe']" in output
    assert "rebuilt (3 recipes, 4 meal plans copied)" in output


def test_rebuild_accepts_main_era_recipe_with_unique_title(tmp_path: Path, capsys: pytest.CaptureFixture[str]):
    schema = [MAIN_ERA_RECIPE_DDL if statement == LIVE_RECIPE_DDL else statement for statement in LEGACY_SCHEMA]
    db_path = _build_db(tmp_path / "main_era.db", schema)
    assert _unique_title_index(db_path) == [("sqlite_autoindex_recipe_1", 1, ["title"])]
    capsys.readouterr()

    assert _backed_up_rebuild(db_path) is True

    output = capsys.readouterr().out
    assert _unique_title_index(db_path) == [("sqlite_autoindex_recipe_1", 1, ["title"])]
    assert "dropped indexes/triggers" not in output
    assert "sqlite_autoindex" not in output


def test_rebuild_aborts_when_legacy_column_missing(live_like_db: str):
    _execute_with_foreign_keys_off(live_like_db, 'ALTER TABLE mealplan DROP COLUMN "mealOfDay"')

    _assert_aborts_unchanged(live_like_db, "missing")


def test_rebuild_raises_when_table_missing(live_like_db: str, tmp_path: Path):
    no_recipe_db = tmp_path / "no_recipe.db"
    _online_copy(live_like_db, no_recipe_db)
    _execute_with_foreign_keys_off(live_like_db, "DROP TABLE mealplan")
    _execute_with_foreign_keys_off(str(no_recipe_db), "DROP TABLE recipe")

    with pytest.raises(RuntimeError, match="no mealplan table"):
        rebuild_recipe_mealplan_tables(live_like_db)
    with pytest.raises(RuntimeError, match="no recipe table"):
        rebuild_recipe_mealplan_tables(str(no_recipe_db))


def test_rebuild_exits_without_backup_and_leaves_db_unchanged(live_like_db: str):
    before = _snapshot(live_like_db)

    with pytest.raises(SystemExit, match=r"legacy\.db\.bak not found"):
        rebuild_recipe_mealplan_tables(live_like_db)

    assert _snapshot(live_like_db) == before


def test_rebuild_exits_with_stale_backup_and_leaves_db_unchanged(live_like_db: str):
    _online_copy(live_like_db, Path(f"{live_like_db}.bak"))
    backup_mtime = os.path.getmtime(f"{live_like_db}.bak")
    os.utime(live_like_db, (backup_mtime + 10, backup_mtime + 10))
    before = _snapshot(live_like_db)

    with pytest.raises(SystemExit, match="is older than"):
        rebuild_recipe_mealplan_tables(live_like_db)

    assert _snapshot(live_like_db) == before


def test_recipe_mealplan_rebuild_state(live_like_db: str, tmp_path: Path):
    partial_recipe_db = tmp_path / "partial_recipe.db"
    partial_mealplan_db = tmp_path / "partial_mealplan.db"
    _online_copy(live_like_db, partial_recipe_db)
    _online_copy(live_like_db, partial_mealplan_db)
    _execute_with_foreign_keys_off(str(partial_recipe_db), "ALTER TABLE recipe ADD COLUMN abbreviation VARCHAR")
    _execute_with_foreign_keys_off(
        str(partial_mealplan_db), "ALTER TABLE mealplan ADD COLUMN leftover BOOLEAN NOT NULL DEFAULT 0"
    )

    assert recipe_mealplan_rebuild_state(live_like_db) == "legacy"
    _backed_up_rebuild(live_like_db)
    assert recipe_mealplan_rebuild_state(live_like_db) == "rebuilt"
    assert recipe_mealplan_rebuild_state(str(partial_recipe_db)) == "partial"
    assert recipe_mealplan_rebuild_state(str(partial_mealplan_db)) == "partial"

    # A fresh install (create_all on the branch's models) is already rebuilt and needs no run.
    import models  # noqa: F401  (registers every table on SQLModel.metadata)

    fresh_path = tmp_path / "fresh.db"
    engine = create_engine(f"sqlite:///{fresh_path}")
    SQLModel.metadata.create_all(engine)
    engine.dispose()

    assert recipe_mealplan_rebuild_state(str(fresh_path)) == "rebuilt"


@pytest.fixture(name="run_dir")
def run_dir_fixture(live_like_db: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """A directory holding the live-like DB as M4I.db (no backup), set as the cwd."""
    run_dir = tmp_path / "run"
    run_dir.mkdir()
    shutil.copyfile(live_like_db, run_dir / "M4I.db")
    monkeypatch.chdir(run_dir)
    return run_dir


def test_main_exits_without_backup(run_dir: Path):
    with pytest.raises(SystemExit, match=r"M4I\.db\.bak not found"):
        main()

    assert recipe_mealplan_rebuild_state(str(run_dir / "M4I.db")) == "legacy"


def test_main_exits_without_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    empty_dir = tmp_path / "empty"
    empty_dir.mkdir()
    monkeypatch.chdir(empty_dir)

    with pytest.raises(SystemExit, match=r"M4I\.db not found"):
        main()

    assert not (empty_dir / "M4I.db").exists()


def test_main_noop_when_already_rebuilt_needs_no_backup(run_dir: Path, capsys: pytest.CaptureFixture[str]):
    _backed_up_rebuild(str(run_dir / "M4I.db"))
    os.remove(run_dir / "M4I.db.bak")
    capsys.readouterr()

    main()

    assert capsys.readouterr().out.count("already rebuilt") == 1
    assert not (run_dir / "M4I.db.bak").exists()


def test_script_runs_as_module_cli(run_dir: Path):
    _take_fresh_backup(str(run_dir / "M4I.db"))
    command = [sys.executable, "-m", "scripts.rebuild_recipe_mealplan_tables"]
    environment = {**os.environ, "PYTHONPATH": str(BACKEND_DIR)}

    first_run = subprocess.run(command, cwd=run_dir, env=environment, capture_output=True, text=True)

    assert first_run.returncode == 0, first_run.stderr
    assert "recipe, mealplan: rebuilt (3 recipes, 4 meal plans copied)" in first_run.stdout
    assert "ModuleNotFoundError" not in first_run.stderr

    second_run = subprocess.run(command, cwd=run_dir, env=environment, capture_output=True, text=True)

    assert second_run.returncode == 0, second_run.stderr
    assert second_run.stdout.count("already rebuilt") == 1
