"""Tests for scripts/rebuild_pantryitem_table.py against a hand-built copy of the live DB.

Never touches the real M4I.db: every test builds its own SQLite file under pytest's tmp_path
from the live post-F18 DDL and rows (read 2026-10-18) and runs the script against it.
"""
import os
import shutil
import sqlite3
import subprocess
import sys
from contextlib import closing
from pathlib import Path

import pytest

from scripts.rebuild_pantryitem_table import (
    main,
    pantryitem_rebuild_state,
    rebuild_pantryitem_table,
)

BACKEND_DIR = Path(__file__).resolve().parents[1]

LEGACY_SCHEMA = [
    "CREATE TABLE ingredient (name VARCHAR NOT NULL, qualifiers JSON, density FLOAT, \"massUnit\" VARCHAR, \"volumeUnit\" VARCHAR, id INTEGER NOT NULL, PRIMARY KEY (id))",
    "CREATE TABLE room (name VARCHAR NOT NULL, parent_id INTEGER, id INTEGER NOT NULL, PRIMARY KEY (id), FOREIGN KEY(parent_id) REFERENCES room (id))",
    "CREATE TABLE store (\n\tname VARCHAR NOT NULL, \n\tcolor VARCHAR NOT NULL, \n\tid INTEGER NOT NULL, \n\tPRIMARY KEY (id), \n\tUNIQUE (name)\n)",
    "CREATE TABLE \"product\" (\n\tbarcode VARCHAR, \n\tformat VARCHAR, \n\tname VARCHAR NOT NULL, \n\tbrand VARCHAR, \n\tdescription VARCHAR, \n\t\"containerSize\" FLOAT NOT NULL, \n\t\"containerUnit\" VARCHAR(6) NOT NULL, \n\tingredient_id INTEGER, \n\tstore_id INTEGER, \n\t\"storeOrder\" FLOAT, \n\tid INTEGER NOT NULL, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(ingredient_id) REFERENCES ingredient (id), \n\tFOREIGN KEY(store_id) REFERENCES store (id)\n)",
    "CREATE UNIQUE INDEX ix_product_barcode ON product (barcode)",
    "CREATE TABLE pantryitem (\n\tqty FLOAT NOT NULL, \n\t\"containerSize\" FLOAT NOT NULL, \n\t\"containerUnit\" VARCHAR NOT NULL, \n\tbrand VARCHAR, \n\tstore VARCHAR, \n\t\"expiryDate\" DATE, \n\tlisted BOOLEAN NOT NULL, \n\tingredient_id INTEGER NOT NULL, \n\tproduct_id INTEGER, \n\troom_id INTEGER, \n\tid INTEGER NOT NULL, \n\t\"lastStocked\" DATE NOT NULL, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(ingredient_id) REFERENCES ingredient (id), \n\tFOREIGN KEY(product_id) REFERENCES product (id), \n\tFOREIGN KEY(room_id) REFERENCES room (id)\n)",
]
# product and pantryitem are the live DDL verbatim (read 2026-10-18); ingredient, room and
# store only need to be FK-compatible parents.

PANTRY_INSERT_COLUMNS = (
    'id, qty, "containerSize", "containerUnit", brand, store, "expiryDate", listed, '
    'ingredient_id, product_id, room_id, "lastStocked"'
)
PANTRY_ROWS = [
    (1, 2, 8, "ozm", None, None, "2024-06-14", 0, 1, None, None, "2024-06-01"),
    (2, 0.5, 24, "fl oz", "Ragu", None, None, 0, 26, None, None, "2024-06-01"),
    (3, 4, 8, "tbsp", "Kerrygold", None, None, 0, 4, None, None, "2024-06-01"),
    (4, 1, 7, "fl oz", "Keystone", None, None, 1, 43, 2, None, "2026-07-21"),
    (5, 1, 1, "ea", "GIANT", None, None, 0, 4, 3, None, "2026-10-12"),
    (6, 1, 32, "tbsp", "GIANT", None, None, 1, 44, 4, 5, "2026-10-12"),
    (7, 1, 32, "tbsp", "GIANT", None, None, 1, 4, 3, 6, "2026-10-12"),
]
PRODUCT_COLUMNS = (
    'barcode, format, name, brand, description, "containerSize", "containerUnit", '
    'ingredient_id, store_id, "storeOrder"'
)
KEPT_PANTRY_COLUMNS = 'id, qty, "expiryDate", listed, room_id, "lastStocked"'


def _build_db(path: Path, schema: list[str]) -> str:
    with closing(sqlite3.connect(path)) as conn:
        for statement in schema:
            conn.execute(statement)
        conn.execute(
            "INSERT INTO ingredient (id, name) VALUES "
            "(1, 'strawberries'), (4, 'butter'), (26, 'sauce'), (43, 'Candle'), (44, 'Butter')"
        )
        conn.execute(
            "INSERT INTO room (id, name, parent_id) VALUES "
            "(4, 'Fridge', NULL), (5, 'Shelf 1', 4), (6, 'Shelf 2', 4)"
        )
        conn.execute(
            "INSERT INTO product (id, barcode, format, name, brand, description, \"containerSize\", "
            "\"containerUnit\", ingredient_id) VALUES "
            "(2, '0650174040359', 'ean_13', 'Candle', 'Keystone', 'Midsummer Night', 7, 'fl oz', 43), "
            "(3, '688267074714', 'upc_a', 'Sweet Cream Butter', 'GIANT', 'unsalted', 1, 'ea', 4), "
            "(4, '0688267074714', 'ean_13', 'Sweet Cream Butter', 'GIANT', 'unsalted', 1, 'ea', 44)"
        )
        conn.executemany(
            f"INSERT INTO pantryitem ({PANTRY_INSERT_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            PANTRY_ROWS,
        )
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
    """Take a fresh ``<db_path>.bak`` (the gate rebuild_pantryitem_table enforces), then rebuild."""
    _take_fresh_backup(db_path)
    return rebuild_pantryitem_table(db_path)


def _snapshot(db_path: str) -> tuple[list[tuple], list[tuple], list[tuple]]:
    """Every schema object plus all pantryitem and product rows, for unchanged-state checks."""
    schema = _query(db_path, "SELECT type, name, sql FROM sqlite_master ORDER BY name")
    pantry_rows = _query(db_path, "SELECT * FROM pantryitem ORDER BY id")
    product_rows = _query(db_path, "SELECT * FROM product ORDER BY id")
    return schema, pantry_rows, product_rows


def _product_row(db_path: str, product_id: int) -> tuple:
    return _query(db_path, f"SELECT {PRODUCT_COLUMNS} FROM product WHERE id = ?", (product_id,))[0]


def _product_ids_by_pantry_row(db_path: str) -> dict[int, int]:
    return dict(_query(db_path, "SELECT id, product_id FROM pantryitem ORDER BY id"))


def _assert_aborts_unchanged(db_path: str, match: str, *expected_fragments: str) -> None:
    before = _snapshot(db_path)

    with pytest.raises(RuntimeError, match=match) as raised:
        _backed_up_rebuild(db_path)

    for fragment in expected_fragments:
        assert fragment in str(raised.value)
    assert _snapshot(db_path) == before


def test_rebuild_slims_pantryitem(live_like_db: str):
    assert _backed_up_rebuild(live_like_db) is True

    columns = _query(live_like_db, "PRAGMA table_info(pantryitem)")
    assert [row[1] for row in columns] == [
        "qty", "expiryDate", "listed", "product_id", "room_id", "id", "lastStocked",
    ]
    assert {row[1]: row[3] for row in columns}["product_id"] == 1
    foreign_keys = {
        (row[3], row[2], row[4]) for row in _query(live_like_db, "PRAGMA foreign_key_list(pantryitem)")
    }
    assert foreign_keys == {("product_id", "product", "id"), ("room_id", "room", "id")}


def test_rebuild_preserves_rows_ids_and_kept_values(live_like_db: str):
    before = _query(live_like_db, f"SELECT {KEPT_PANTRY_COLUMNS} FROM pantryitem ORDER BY id")

    _backed_up_rebuild(live_like_db)

    after = _query(live_like_db, f"SELECT {KEPT_PANTRY_COLUMNS} FROM pantryitem ORDER BY id")
    assert [row[0] for row in after] == [1, 2, 3, 4, 5, 6, 7]
    assert after == before


def test_rebuild_applies_data_fixes(live_like_db: str):
    product_two_before = _product_row(live_like_db, 2)
    product_three_before = _product_row(live_like_db, 3)
    product_four_before = _product_row(live_like_db, 4)

    _backed_up_rebuild(live_like_db)

    product_ids = _product_ids_by_pantry_row(live_like_db)
    assert {pantry_id: product_ids[pantry_id] for pantry_id in (4, 5, 6, 7)} == {4: 2, 5: 3, 6: 3, 7: 3}
    new_product_ids = [product_ids[pantry_id] for pantry_id in (1, 2, 3)]
    assert len(set(new_product_ids)) == 3
    assert not set(new_product_ids) & {2, 3, 4}
    assert [_product_row(live_like_db, product_id) for product_id in new_product_ids] == [
        (None, None, "Strawberries", None, None, 8.0, "ozm", 1, None, None),
        (None, None, "Ragu", "Ragu", None, 24.0, "fl oz", 26, None, None),
        (None, None, "Kerrygold butter", "Kerrygold", None, 8.0, "tbsp", 4, None, None),
    ]
    expected_butter = product_three_before[:5] + (32.0, "tbsp") + product_three_before[7:]
    assert _product_row(live_like_db, 3) == expected_butter
    assert _product_row(live_like_db, 4) == product_four_before
    assert 4 not in product_ids.values()
    assert _product_row(live_like_db, 2) == product_two_before


def test_rebuild_frozen_shape(live_like_db: str):
    _backed_up_rebuild(live_like_db)

    assert _query(live_like_db, "SELECT name FROM sqlite_master WHERE name = 'pantryitem_new'") == []
    assert _query(live_like_db, "PRAGMA index_list(pantryitem)") == []
    assert _query(live_like_db, "PRAGMA foreign_key_check") == []
    with closing(sqlite3.connect(live_like_db)) as conn, pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO pantryitem (qty, listed, product_id, id, \"lastStocked\") "
            "VALUES (1, 0, NULL, 50, '2026-10-18')"
        )


def test_rebuild_second_run_is_noop_and_needs_no_backup(live_like_db: str):
    _backed_up_rebuild(live_like_db)
    after_first_run = _snapshot(live_like_db)
    os.remove(f"{live_like_db}.bak")

    assert rebuild_pantryitem_table(live_like_db) is False

    assert _snapshot(live_like_db) == after_first_run


def test_rebuild_aborts_on_drifted_fix_row(live_like_db: str):
    _execute_with_foreign_keys_off(live_like_db, 'UPDATE pantryitem SET "containerSize" = 9 WHERE id = 1')

    _assert_aborts_unchanged(live_like_db, "preconditions", "pantryitem 1")


def test_rebuild_abort_lists_every_mismatch(live_like_db: str):
    _execute_with_foreign_keys_off(
        live_like_db,
        'UPDATE pantryitem SET "containerSize" = 9 WHERE id = 1',
        "UPDATE product SET \"containerUnit\" = 'g' WHERE id = 3",
    )

    _assert_aborts_unchanged(live_like_db, "preconditions", "pantryitem 1", "product 3")


def test_rebuild_aborts_on_drifted_butter_product(live_like_db: str):
    _execute_with_foreign_keys_off(live_like_db, "UPDATE product SET \"containerUnit\" = 'g' WHERE id = 3")

    _assert_aborts_unchanged(live_like_db, "preconditions", "product 3")


def test_rebuild_aborts_on_unknown_size_mismatch(live_like_db: str):
    _execute_with_foreign_keys_off(live_like_db, 'UPDATE pantryitem SET "containerSize" = 8 WHERE id = 4')

    _assert_aborts_unchanged(live_like_db, "disagrees", "pantryitem 4")


def test_rebuild_aborts_when_known_mismatch_drifted(live_like_db: str):
    _execute_with_foreign_keys_off(live_like_db, 'UPDATE pantryitem SET "containerSize" = 2 WHERE id = 5')

    _assert_aborts_unchanged(live_like_db, "disagrees", "pantryitem 5")


def test_rebuild_aborts_when_known_mismatch_now_agrees(live_like_db: str):
    _execute_with_foreign_keys_off(
        live_like_db,
        "UPDATE pantryitem SET \"containerSize\" = 32, \"containerUnit\" = 'tbsp' WHERE id = 5",
    )

    _assert_aborts_unchanged(live_like_db, "no longer disagrees", "pantryitem 5")


def test_rebuild_aborts_when_store_would_be_lost(live_like_db: str):
    _execute_with_foreign_keys_off(live_like_db, "UPDATE pantryitem SET store = 'Costco' WHERE id = 4")

    _assert_aborts_unchanged(live_like_db, "dropped-column check", "pantryitem 4")


def test_rebuild_aborts_when_brand_would_be_lost(live_like_db: str):
    _execute_with_foreign_keys_off(
        live_like_db, "UPDATE pantryitem SET brand = 'Land O Lakes' WHERE id = 7"
    )

    _assert_aborts_unchanged(live_like_db, "dropped-column check", "pantryitem 7")


def test_rebuild_aborts_when_ingredient_link_would_change(live_like_db: str):
    _execute_with_foreign_keys_off(live_like_db, "UPDATE pantryitem SET ingredient_id = 1 WHERE id = 4")

    _assert_aborts_unchanged(live_like_db, "dropped-column check", "pantryitem 4")


def test_rebuild_aborts_when_a_row_stays_without_product(live_like_db: str):
    _execute_with_foreign_keys_off(
        live_like_db,
        f"INSERT INTO pantryitem ({PANTRY_INSERT_COLUMNS}) VALUES "
        "(8, 1, 1, 'ea', NULL, NULL, NULL, 1, 1, NULL, NULL, '2026-10-18')",
    )

    _assert_aborts_unchanged(live_like_db, "without a product", "[8]")


def test_rebuild_aborts_and_rolls_back_on_fk_violation(live_like_db: str):
    _execute_with_foreign_keys_off(live_like_db, "UPDATE pantryitem SET room_id = 99 WHERE id = 4")

    _assert_aborts_unchanged(live_like_db, "foreign_key_check")

    assert _query(live_like_db, "SELECT name FROM sqlite_master WHERE name = 'pantryitem_new'") == []


def test_rebuild_refuses_partial_state(live_like_db: str):
    _execute_with_foreign_keys_off(live_like_db, "ALTER TABLE pantryitem DROP COLUMN store")

    with pytest.raises(RuntimeError, match="partial"):
        rebuild_pantryitem_table(live_like_db)


def test_rebuild_refuses_unexpected_extra_column(live_like_db: str):
    _execute_with_foreign_keys_off(live_like_db, "ALTER TABLE pantryitem ADD COLUMN note VARCHAR")

    _assert_aborts_unchanged(live_like_db, "differ from the expected")


def test_rebuild_refuses_unexpected_index(live_like_db: str):
    _execute_with_foreign_keys_off(live_like_db, "CREATE INDEX ix_pantry_room ON pantryitem (room_id)")

    _assert_aborts_unchanged(live_like_db, "unexpected indexes or triggers")


def test_rebuild_refuses_pre_f18_product(tmp_path: Path):
    pre_f18_product_ddl = (
        LEGACY_SCHEMA[3]
        .replace(' \n\tstore_id INTEGER,', '')
        .replace(' \n\t"storeOrder" FLOAT,', '')
        .replace(', \n\tFOREIGN KEY(store_id) REFERENCES store (id)', '')
    )
    assert "store" not in pre_f18_product_ddl
    schema = LEGACY_SCHEMA[:3] + [pre_f18_product_ddl] + LEGACY_SCHEMA[4:]
    db_path = _build_db(tmp_path / "pre_f18.db", schema)
    before = _snapshot(db_path)

    # No .bak on purpose: this read-only refusal comes before the backup gate.
    with pytest.raises(RuntimeError, match="rebuild_product_table first"):
        rebuild_pantryitem_table(db_path)

    assert _snapshot(db_path) == before


def test_rebuild_raises_when_pantryitem_table_missing(tmp_path: Path):
    path = str(tmp_path / "no_pantryitem.db")
    _execute_with_foreign_keys_off(path, "CREATE TABLE t (x)")

    with pytest.raises(RuntimeError, match="no pantryitem table"):
        rebuild_pantryitem_table(path)
    with pytest.raises(RuntimeError, match="no pantryitem table"):
        pantryitem_rebuild_state(path)


def test_rebuild_exits_without_backup_and_leaves_db_unchanged(live_like_db: str):
    before = _snapshot(live_like_db)

    with pytest.raises(SystemExit, match=r"legacy\.db\.bak not found"):
        rebuild_pantryitem_table(live_like_db)

    assert _snapshot(live_like_db) == before


def test_rebuild_exits_with_stale_backup_and_leaves_db_unchanged(live_like_db: str):
    _online_copy(live_like_db, Path(f"{live_like_db}.bak"))
    backup_mtime = os.path.getmtime(f"{live_like_db}.bak")
    os.utime(live_like_db, (backup_mtime + 10, backup_mtime + 10))
    before = _snapshot(live_like_db)

    with pytest.raises(SystemExit, match="is older than"):
        rebuild_pantryitem_table(live_like_db)

    assert _snapshot(live_like_db) == before


def test_pantryitem_rebuild_state(live_like_db: str, tmp_path: Path):
    partial_db = tmp_path / "partial.db"
    _online_copy(live_like_db, partial_db)
    _execute_with_foreign_keys_off(str(partial_db), "ALTER TABLE pantryitem DROP COLUMN store")

    assert pantryitem_rebuild_state(live_like_db) == "legacy"
    _backed_up_rebuild(live_like_db)
    assert pantryitem_rebuild_state(live_like_db) == "rebuilt"
    assert pantryitem_rebuild_state(str(partial_db)) == "partial"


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

    assert pantryitem_rebuild_state(str(run_dir / "M4I.db")) == "legacy"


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
    command = [sys.executable, "-m", "scripts.rebuild_pantryitem_table"]
    environment = {**os.environ, "PYTHONPATH": str(BACKEND_DIR)}

    first_run = subprocess.run(command, cwd=run_dir, env=environment, capture_output=True, text=True)

    assert first_run.returncode == 0, first_run.stderr
    assert "pantryitem: rebuilt (7 rows copied, 3 products created)" in first_run.stdout
    assert "ModuleNotFoundError" not in first_run.stderr

    second_run = subprocess.run(command, cwd=run_dir, env=environment, capture_output=True, text=True)

    assert second_run.returncode == 0, second_run.stderr
    assert second_run.stdout.count("already rebuilt") == 1
