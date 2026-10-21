"""Tests for scripts/rebuild_product_table.py against a hand-built legacy DB.

Never touches the real M4I.db: every test builds its own SQLite file under
pytest's tmp_path from the old (pre-F18) DDL and runs the script against it.
"""
import os
import shutil
import sqlite3
import subprocess
import sys
from contextlib import closing
from pathlib import Path

import pytest

from scripts.rebuild_product_table import (
    STORE_COLUMNS,
    main,
    product_rebuild_state,
    rebuild_product_table,
)

BACKEND_DIR = Path(__file__).resolve().parents[1]

OLD_SCHEMA = [
    "CREATE TABLE ingredient (name VARCHAR NOT NULL, qualifiers JSON, density FLOAT, \"massUnit\" VARCHAR, \"volumeUnit\" VARCHAR, id INTEGER NOT NULL, PRIMARY KEY (id))",
    "CREATE TABLE room (name VARCHAR NOT NULL, parent_id INTEGER, id INTEGER NOT NULL, PRIMARY KEY (id), FOREIGN KEY(parent_id) REFERENCES room (id))",
    "CREATE TABLE product (\n\tbarcode VARCHAR, \n\tformat VARCHAR, \n\tname VARCHAR NOT NULL, \n\tbrand VARCHAR, \n\tdescription VARCHAR, \n\t\"containerSize\" FLOAT NOT NULL, \n\t\"containerUnit\" VARCHAR NOT NULL, \n\tingredient_id INTEGER, \n\tid INTEGER NOT NULL, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(ingredient_id) REFERENCES ingredient (id)\n)",
    "CREATE UNIQUE INDEX ix_product_barcode ON product (barcode)",
    "CREATE TABLE pantryitem (\n\tqty FLOAT NOT NULL, \n\t\"containerSize\" FLOAT NOT NULL, \n\t\"containerUnit\" VARCHAR NOT NULL, \n\tbrand VARCHAR, \n\tstore VARCHAR, \n\t\"expiryDate\" DATE, \n\tlisted BOOLEAN NOT NULL, \n\tingredient_id INTEGER NOT NULL, \n\tproduct_id INTEGER, \n\troom_id INTEGER, \n\tid INTEGER NOT NULL, \n\t\"lastStocked\" DATE NOT NULL, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(ingredient_id) REFERENCES ingredient (id), \n\tFOREIGN KEY(product_id) REFERENCES product (id), \n\tFOREIGN KEY(room_id) REFERENCES room (id)\n)",
]
# product and pantryitem are the live DDL verbatim (read 2026-10-18); ingredient and room only
# need to be FK-compatible parents, since the rebuild never touches them.

OLD_PRODUCT_COLUMNS = (
    "barcode", "format", "name", "brand", "description",
    "containerSize", "containerUnit", "ingredient_id", "id",
)
EXISTING_STORE_DDL = (
    "CREATE TABLE store (name VARCHAR NOT NULL, color VARCHAR NOT NULL, id INTEGER NOT NULL, "
    "PRIMARY KEY (id), UNIQUE (name))"
)
ADD_ONLY_STORE_ID = "ALTER TABLE product ADD COLUMN store_id INTEGER"


@pytest.fixture(name="legacy_db")
def legacy_db_fixture(tmp_path: Path) -> str:
    path = tmp_path / "legacy.db"
    with closing(sqlite3.connect(path)) as conn:
        for statement in OLD_SCHEMA:
            conn.execute(statement)
        conn.execute("INSERT INTO ingredient (name, id) VALUES ('tomato sauce', 1), ('milk', 2)")
        conn.execute("INSERT INTO room (name, id) VALUES ('Kitchen', 1)")
        conn.execute(
            "INSERT INTO product (barcode, format, name, brand, description, \"containerSize\", "
            "\"containerUnit\", ingredient_id, id) VALUES "
            "('036200002506', 'upc_a', 'Ragu', 'Ragu', 'Pasta sauce', 24, 'fl oz', 1, 2), "
            "(NULL, NULL, 'Milk', NULL, NULL, 1, 'gal', 2, 4), "
            "('012345678905', 'ean_13', 'Passata', 'Mutti', NULL, 700, 'g', 1, 7)"
        )
        conn.execute(
            "INSERT INTO pantryitem (qty, \"containerSize\", \"containerUnit\", listed, ingredient_id, "
            "product_id, room_id, id, \"lastStocked\") VALUES "
            "(1, 1, 'gal', 0, 2, 4, 1, 1, '2026-10-01'), "
            "(2, 24, 'fl oz', 1, 1, NULL, NULL, 2, '2026-10-02')"
        )
        conn.commit()
    return str(path)


def _query(db_path: str, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db_path)) as conn:
        return conn.execute(sql).fetchall()


def _execute_with_foreign_keys_off(db_path: str, *statements: str) -> None:
    with closing(sqlite3.connect(db_path)) as conn:
        conn.execute("PRAGMA foreign_keys = OFF")
        for statement in statements:
            conn.execute(statement)
        conn.commit()


def _snapshot(db_path: str) -> tuple[list[tuple], list[tuple]]:
    """Every schema object's SQL plus all product rows, for unchanged-state comparisons."""
    schema = _query(db_path, "SELECT type, name, sql FROM sqlite_master ORDER BY type, name")
    product_rows = _query(db_path, "SELECT * FROM product ORDER BY id")
    return schema, product_rows


def _old_product_rows(db_path: str) -> list[tuple]:
    quoted = ", ".join(f'"{column}"' for column in OLD_PRODUCT_COLUMNS)
    return _query(db_path, f"SELECT {quoted} FROM product ORDER BY id")


def _product_column_names(db_path: str) -> list[str]:
    return [row[1] for row in _query(db_path, "PRAGMA table_info(product)")]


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
    """Take a fresh ``<db_path>.bak`` (the gate rebuild_product_table enforces), then rebuild."""
    _take_fresh_backup(db_path)
    return rebuild_product_table(db_path)


def test_rebuild_adds_store_columns_and_nullable_ingredient(legacy_db: str):
    assert _backed_up_rebuild(legacy_db) is True

    columns = {row[1]: row for row in _query(legacy_db, "PRAGMA table_info(product)")}
    assert list(columns) == [
        "barcode", "format", "name", "brand", "description", "containerSize",
        "containerUnit", "ingredient_id", "store_id", "storeOrder", "id",
    ]
    for nullable_column in ("ingredient_id", "store_id", "storeOrder"):
        assert columns[nullable_column][3] == 0, nullable_column
    assert columns["storeOrder"][2] == "FLOAT"

    foreign_keys = {(row[3], row[2], row[4]) for row in _query(legacy_db, "PRAGMA foreign_key_list(product)")}
    assert foreign_keys == {("ingredient_id", "ingredient", "id"), ("store_id", "store", "id")}


def test_rebuild_allows_null_ingredient_and_enforces_store_fk(legacy_db: str):
    _backed_up_rebuild(legacy_db)

    with closing(sqlite3.connect(legacy_db)) as conn:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("INSERT INTO store (name, color, id) VALUES ('Costco', '#2e7d32', 1)")
        conn.execute(
            "INSERT INTO product (name, \"containerSize\", \"containerUnit\", ingredient_id, store_id, id) "
            "VALUES ('Paper towels', 12, 'ea', NULL, 1, 50)"
        )
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                "INSERT INTO product (name, \"containerSize\", \"containerUnit\", store_id, id) "
                "VALUES ('Orphan', 1, 'ea', 99, 51)"
            )
        conn.commit()

    assert _query(legacy_db, "SELECT ingredient_id, store_id FROM product WHERE id = 50") == [(None, 1)]
    assert _query(legacy_db, "PRAGMA foreign_key_check") == []


def test_rebuild_preserves_rows_and_ids(legacy_db: str):
    before = _old_product_rows(legacy_db)

    _backed_up_rebuild(legacy_db)

    after = _old_product_rows(legacy_db)
    assert [row[-1] for row in after] == [2, 4, 7]
    assert after == before
    assert _query(legacy_db, 'SELECT store_id, "storeOrder" FROM product ORDER BY id') == [(None, None)] * 3


def test_rebuild_recreates_barcode_unique_index(legacy_db: str):
    _backed_up_rebuild(legacy_db)

    indexes = {row[1]: row[2] for row in _query(legacy_db, "PRAGMA index_list(product)")}
    assert indexes["ix_product_barcode"] == 1
    with closing(sqlite3.connect(legacy_db)) as conn, pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO product (barcode, name, \"containerSize\", \"containerUnit\", id) "
            "VALUES ('036200002506', 'Dup', 1, 'ea', 50)"
        )


def test_rebuild_keeps_pantryitem_fk_pointing_at_product(legacy_db: str):
    _backed_up_rebuild(legacy_db)

    product_fk_targets = [row[2] for row in _query(legacy_db, "PRAGMA foreign_key_list(pantryitem)") if row[3] == "product_id"]
    assert product_fk_targets == ["product"]
    assert _query(legacy_db, "SELECT name FROM sqlite_master WHERE name = 'product_new'") == []
    assert _query(legacy_db, "PRAGMA foreign_key_check") == []


def test_rebuild_creates_store_table(legacy_db: str):
    _backed_up_rebuild(legacy_db)

    assert _query(legacy_db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'store'") == [("store",)]
    store_info = _query(legacy_db, "PRAGMA table_info(store)")
    assert [(row[1], row[2], row[3], row[5]) for row in store_info] == STORE_COLUMNS
    with closing(sqlite3.connect(legacy_db)) as conn:
        conn.execute("INSERT INTO store (name, color) VALUES ('Costco', '#2e7d32')")
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute("INSERT INTO store (name, color) VALUES ('Costco', '#000000')")


def test_rebuild_frozen_indexes(legacy_db: str):
    _backed_up_rebuild(legacy_db)

    with closing(sqlite3.connect(legacy_db)) as conn:
        def index_list(table: str) -> list[tuple]:
            return sorted((row[1], row[2], row[3]) for row in conn.execute(f"pragma index_list({table})"))

        assert index_list("product") == [("ix_product_barcode", 1, "c")]
        assert index_list("store") == [("sqlite_autoindex_store_1", 1, "u")]
        index_sql = conn.execute(
            "select sql from sqlite_master where type = 'index' and tbl_name = 'product' and sql is not null"
        ).fetchall()
    assert index_sql == [("CREATE UNIQUE INDEX ix_product_barcode ON product (barcode)",)]


def test_rebuild_tolerates_existing_store_table(legacy_db: str):
    _execute_with_foreign_keys_off(
        legacy_db,
        EXISTING_STORE_DDL,
        "INSERT INTO store (name, color, id) VALUES ('Costco', '#2e7d32', 1)",
    )

    assert _backed_up_rebuild(legacy_db) is True

    assert _query(legacy_db, "SELECT name, color, id FROM store") == [("Costco", "#2e7d32", 1)]
    assert _query(legacy_db, "PRAGMA foreign_key_check") == []


@pytest.mark.parametrize(
    ("store_statements", "message"),
    [
        (
            ["CREATE TABLE store (name VARCHAR NOT NULL, id INTEGER NOT NULL, PRIMARY KEY (id))"],
            "existing store columns",
        ),
        (
            [
                "CREATE TABLE store (name VARCHAR NOT NULL, color VARCHAR, "
                "id INTEGER NOT NULL, PRIMARY KEY (id), UNIQUE (name))"
            ],
            "existing store columns",
        ),
        (
            [
                "CREATE TABLE store (name VARCHAR NOT NULL, color TEXT NOT NULL, "
                "id INTEGER NOT NULL, PRIMARY KEY (id), UNIQUE (name))"
            ],
            "existing store columns",
        ),
        (
            [
                "CREATE TABLE store (id INTEGER NOT NULL, name VARCHAR NOT NULL, "
                "color VARCHAR NOT NULL, PRIMARY KEY (id), UNIQUE (name))"
            ],
            "existing store columns",
        ),
        (
            [
                "CREATE TABLE store (name VARCHAR NOT NULL, color VARCHAR NOT NULL, "
                "id INTEGER NOT NULL, extra TEXT, PRIMARY KEY (id), UNIQUE (name))"
            ],
            "existing store columns",
        ),
        (
            [
                "CREATE TABLE store (name VARCHAR NOT NULL, color VARCHAR NOT NULL, "
                "id INTEGER NOT NULL, PRIMARY KEY (id))"
            ],
            "existing store indexes",
        ),
        (
            [
                "CREATE TABLE store (name VARCHAR NOT NULL, color VARCHAR NOT NULL, "
                "id INTEGER NOT NULL, PRIMARY KEY (id), UNIQUE (color))"
            ],
            "existing store indexes",
        ),
        (
            [EXISTING_STORE_DDL, "CREATE INDEX ix_store_color ON store (color)"],
            "existing store indexes",
        ),
        (
            [
                EXISTING_STORE_DDL,
                "CREATE TRIGGER store_noop AFTER INSERT ON store BEGIN SELECT 1; END",
            ],
            "existing store indexes",
        ),
    ],
    ids=[
        "missing_column",
        "nullable_color",
        "wrong_type",
        "reordered_columns",
        "extra_column",
        "missing_unique",
        "unique_on_wrong_column",
        "extra_index",
        "trigger",
    ],
)
def test_rebuild_refuses_mismatched_existing_store_table(
    legacy_db: str, store_statements: list[str], message: str
):
    _execute_with_foreign_keys_off(legacy_db, *store_statements)
    before = _snapshot(legacy_db)

    with pytest.raises(RuntimeError, match=message):
        _backed_up_rebuild(legacy_db)

    assert _snapshot(legacy_db) == before


def test_rebuild_second_run_is_noop_and_needs_no_backup(legacy_db: str):
    _backed_up_rebuild(legacy_db)
    after_first_run = _snapshot(legacy_db)
    os.remove(f"{legacy_db}.bak")

    assert rebuild_product_table(legacy_db) is False

    assert _snapshot(legacy_db) == after_first_run


def test_rebuild_aborts_and_rolls_back_on_fk_violation(legacy_db: str):
    _execute_with_foreign_keys_off(
        legacy_db,
        "INSERT INTO pantryitem (qty, \"containerSize\", \"containerUnit\", listed, ingredient_id, "
        "product_id, id, \"lastStocked\") VALUES (1, 1, 'ea', 0, 1, 99, 3, '2026-10-03')",
    )
    before = _snapshot(legacy_db)

    with pytest.raises(RuntimeError, match="foreign_key_check"):
        _backed_up_rebuild(legacy_db)

    assert "store_id" not in _product_column_names(legacy_db)
    assert _snapshot(legacy_db) == before
    assert _query(legacy_db, "SELECT name FROM sqlite_master WHERE name = 'product_new'") == []


def test_rebuild_refuses_partial_state(legacy_db: str):
    _execute_with_foreign_keys_off(legacy_db, ADD_ONLY_STORE_ID)

    with pytest.raises(RuntimeError, match="partial"):
        rebuild_product_table(legacy_db)


def test_rebuild_refuses_unexpected_extra_column(legacy_db: str):
    _execute_with_foreign_keys_off(legacy_db, "ALTER TABLE product ADD COLUMN extra TEXT")
    before = _snapshot(legacy_db)

    with pytest.raises(RuntimeError, match="differ from the expected"):
        _backed_up_rebuild(legacy_db)

    assert _snapshot(legacy_db) == before


def test_rebuild_refuses_unexpected_index(legacy_db: str):
    _execute_with_foreign_keys_off(legacy_db, "CREATE INDEX ix_product_name ON product (name)")
    before = _snapshot(legacy_db)

    with pytest.raises(RuntimeError, match="unexpected indexes or triggers"):
        _backed_up_rebuild(legacy_db)

    assert _snapshot(legacy_db) == before


def test_rebuild_raises_when_product_table_missing(tmp_path: Path):
    path = str(tmp_path / "no_product.db")
    _execute_with_foreign_keys_off(path, "CREATE TABLE t (x)")

    with pytest.raises(RuntimeError, match="no product table"):
        rebuild_product_table(path)
    with pytest.raises(RuntimeError, match="no product table"):
        product_rebuild_state(path)


def test_rebuild_exits_without_backup_and_leaves_db_unchanged(legacy_db: str):
    before = _snapshot(legacy_db)

    with pytest.raises(SystemExit, match=r"legacy\.db\.bak not found"):
        rebuild_product_table(legacy_db)

    assert _snapshot(legacy_db) == before


def test_rebuild_exits_with_stale_backup_and_leaves_db_unchanged(legacy_db: str):
    _online_copy(legacy_db, Path(f"{legacy_db}.bak"))
    backup_mtime = os.path.getmtime(f"{legacy_db}.bak")
    os.utime(legacy_db, (backup_mtime + 10, backup_mtime + 10))
    before = _snapshot(legacy_db)

    with pytest.raises(SystemExit, match="is older than"):
        rebuild_product_table(legacy_db)

    assert _snapshot(legacy_db) == before


def test_product_rebuild_state(legacy_db: str, tmp_path: Path):
    partial_db = tmp_path / "partial.db"
    _online_copy(legacy_db, partial_db)
    _execute_with_foreign_keys_off(str(partial_db), ADD_ONLY_STORE_ID)

    assert product_rebuild_state(legacy_db) == "legacy"
    _backed_up_rebuild(legacy_db)
    assert product_rebuild_state(legacy_db) == "rebuilt"
    assert product_rebuild_state(str(partial_db)) == "partial"


@pytest.fixture(name="run_dir")
def run_dir_fixture(legacy_db: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """A directory holding the legacy DB as M4I.db (no backup), set as the cwd."""
    run_dir = tmp_path / "run"
    run_dir.mkdir()
    shutil.copyfile(legacy_db, run_dir / "M4I.db")
    monkeypatch.chdir(run_dir)
    return run_dir


def test_main_exits_without_backup(run_dir: Path):
    with pytest.raises(SystemExit, match=r"M4I\.db\.bak not found"):
        main()

    assert product_rebuild_state(str(run_dir / "M4I.db")) == "legacy"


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


def test_main_exits_cleanly_when_product_table_missing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
):
    run_dir = tmp_path / "fresh"
    run_dir.mkdir()
    _execute_with_foreign_keys_off(str(run_dir / "M4I.db"), "CREATE TABLE t (x)")
    monkeypatch.chdir(run_dir)
    schema_sql = "SELECT type, name, sql FROM sqlite_master ORDER BY type, name"
    before = _query(str(run_dir / "M4I.db"), schema_sql)

    main()

    assert capsys.readouterr().out == "no product table yet; create_all will build the F18 shape\n"
    assert _query(str(run_dir / "M4I.db"), schema_sql) == before
    assert not (run_dir / "M4I.db.bak").exists()


def test_script_runs_as_module_cli(run_dir: Path):
    _take_fresh_backup(str(run_dir / "M4I.db"))
    command = [sys.executable, "-m", "scripts.rebuild_product_table"]
    environment = {**os.environ, "PYTHONPATH": str(BACKEND_DIR)}

    first_run = subprocess.run(command, cwd=run_dir, env=environment, capture_output=True, text=True)

    assert first_run.returncode == 0, first_run.stderr
    assert "product: rebuilt (3 rows copied)" in first_run.stdout
    assert "ModuleNotFoundError" not in first_run.stderr

    second_run = subprocess.run(command, cwd=run_dir, env=environment, capture_output=True, text=True)

    assert second_run.returncode == 0, second_run.stderr
    assert second_run.stdout.count("already rebuilt") == 1
