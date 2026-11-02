"""Tests for scripts/migrate_unit_strings.py against a throwaway temp DB.

Never touches the real M4I.db — each test builds its own SQLite file under
pytest's tmp_path, seeds it with the known-bad literal values the script
targets, and runs the importable run_migration(engine) against that file.
"""
import os
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import get_args

import pytest
from sqlalchemy import text
from sqlalchemy.engine import Connection, Engine
from sqlmodel import SQLModel, create_engine

from enums import ContainerUnit, countUnitsEnum, volumeUnitsEnum
from models.ingredient import Ingredient  # noqa: F401 — registers the table with SQLModel.metadata
from models.pantry import PantryItem  # noqa: F401 — registers the table with SQLModel.metadata
from models.product import Product  # noqa: F401 — registers the table with SQLModel.metadata
from scripts.migrate_unit_strings import MIGRATION_STATEMENTS, assert_recent_backup, run_migration

# The pre-F7 live pantryitem shape, verbatim (the same string as LEGACY_SCHEMA[5] in
# test_rebuild_pantryitem_table.py). The fixture swaps it in after create_all so these
# inserts keep working whatever models/pantry.py declares.
LEGACY_PANTRYITEM_DDL = (
    "CREATE TABLE pantryitem (\n\tqty FLOAT NOT NULL, \n\t\"containerSize\" FLOAT NOT NULL, "
    "\n\t\"containerUnit\" VARCHAR NOT NULL, \n\tbrand VARCHAR, \n\tstore VARCHAR, "
    "\n\t\"expiryDate\" DATE, \n\tlisted BOOLEAN NOT NULL, \n\tingredient_id INTEGER NOT NULL, "
    "\n\tproduct_id INTEGER, \n\troom_id INTEGER, \n\tid INTEGER NOT NULL, "
    "\n\t\"lastStocked\" DATE NOT NULL, \n\tPRIMARY KEY (id), "
    "\n\tFOREIGN KEY(ingredient_id) REFERENCES ingredient (id), "
    "\n\tFOREIGN KEY(product_id) REFERENCES product (id), "
    "\n\tFOREIGN KEY(room_id) REFERENCES room (id)\n)"
)


def _is_container_unit_value(value: str) -> bool:
    """True if `value` is a member value of any enum in the ContainerUnit union."""
    return any(
        value in {member.value for member in enum_class}
        for enum_class in get_args(ContainerUnit)
    )


@pytest.fixture(name="temp_engine")
def temp_engine_fixture(tmp_path: Path):
    engine = create_engine(f"sqlite:///{tmp_path / 'throwaway.db'}")
    SQLModel.metadata.create_all(engine)
    with engine.begin() as connection:
        connection.execute(text("DROP TABLE pantryitem"))
        connection.execute(text(LEGACY_PANTRYITEM_DDL))
        connection.execute(
            text(
                "INSERT INTO ingredient (name, massUnit, volumeUnit) VALUES "
                "('sugar', 'g', 'cm^3'), "
                "('baking powder', 'g', 'cm^3'), "
                "('milk', 'g', 'cm^3'), "
                "('egg', 'g', 'ea'), "
                "('cucumber', 'g', 'cup'), "
                "('mixed greens', NULL, NULL)"
            )
        )
        connection.execute(
            text(
                "INSERT INTO pantryitem "
                "(qty, containerSize, containerUnit, lastStocked, listed, ingredient_id) VALUES "
                "(2, 8, 'oz', '2024-06-01', 0, 1), "  # the known strawberries-row offender
                "(0.5, 24, 'fl oz', '2024-06-01', 0, 5), "
                "(4, 8, 'tbsp', '2024-06-01', 1, 5)"
            )
        )
        connection.execute(
            text(
                "INSERT INTO product (name, containerSize, containerUnit, ingredient_id) VALUES "
                "('legacy-default sauce', 1, 'each', 1), "  # the old never-valid ProductCreate default
                "('bottled milk', 24, 'fl oz', 3)"
            )
        )
    try:
        yield engine
    finally:
        engine.dispose()


def test_run_migration_normalizes_known_bad_volume_units(temp_engine: Engine):
    rows_affected = run_migration(temp_engine)

    assert rows_affected["ingredient.volumeUnit 'cm^3' -> 'cm³'"] == 3

    with temp_engine.connect() as connection:
        remaining = connection.execute(
            text("SELECT DISTINCT volumeUnit FROM ingredient WHERE volumeUnit IS NOT NULL")
        ).scalars().all()
    # F31: 'ea' is a valid volumeUnit (mass-per-ea density), so it survives too.
    allowed_values = {member.value for member in volumeUnitsEnum} | {
        member.value for member in countUnitsEnum
    }
    for value in remaining:
        assert value in allowed_values, f"'{value}' is not a volume or count unit"


def test_run_migration_normalizes_known_bad_container_units(temp_engine: Engine):
    rows_affected = run_migration(temp_engine)

    assert rows_affected["pantryitem.containerUnit 'oz' -> 'ozm'"] == 1
    assert rows_affected["product.containerUnit 'each' -> 'ea'"] == 1

    with temp_engine.connect() as connection:
        remaining = connection.execute(
            text(
                "SELECT DISTINCT containerUnit FROM pantryitem "
                "UNION SELECT DISTINCT containerUnit FROM product"
            )
        ).scalars().all()
    assert remaining, "expected seeded pantryitem/product rows to survive the migration"
    for value in remaining:
        assert _is_container_unit_value(value), f"'{value}' is not in the ContainerUnit vocabulary"


def test_run_migration_leaves_valid_and_null_rows_untouched(temp_engine: Engine):
    run_migration(temp_engine)

    with temp_engine.connect() as connection:
        cucumber_unit = connection.execute(
            text("SELECT volumeUnit FROM ingredient WHERE name = 'cucumber'")
        ).scalar_one()
        egg_unit = connection.execute(
            text("SELECT volumeUnit FROM ingredient WHERE name = 'egg'")
        ).scalar_one()
        null_count = connection.execute(
            text("SELECT COUNT(*) FROM ingredient WHERE volumeUnit IS NULL")
        ).scalar_one()
        row_count = connection.execute(text("SELECT COUNT(*) FROM ingredient")).scalar_one()
        untouched_container_units = connection.execute(
            text("SELECT containerUnit FROM pantryitem WHERE id IN (2, 3) ORDER BY id")
        ).scalars().all()

    assert cucumber_unit == "cup"
    # F31: egg's 'ea' is a valid volumeUnit and is kept; only mixed greens'
    # pre-existing NULL remains. No rows created or deleted.
    assert egg_unit == "ea"
    assert null_count == 1
    assert row_count == 6
    # already-valid containerUnit values pass through unchanged.
    assert untouched_container_units == ["fl oz", "tbsp"]


def test_run_migration_second_run_is_idempotent_no_op(temp_engine: Engine):
    # The script's docstring claims it is "safe to re-run after a partial
    # failure... idempotent end to end" — verify: a second run against an
    # already-migrated DB raises no error, touches zero rows, and leaves every
    # row's values (and the row counts) exactly as the first run left them.
    run_migration(temp_engine)

    def _snapshot(connection: Connection) -> tuple[list, list, list]:
        ingredients = connection.execute(
            text("SELECT id, name, massUnit, volumeUnit FROM ingredient ORDER BY id")
        ).all()
        pantry_items = connection.execute(
            text(
                "SELECT id, qty, containerSize, containerUnit, lastStocked, listed, "
                "ingredient_id FROM pantryitem ORDER BY id"
            )
        ).all()
        products = connection.execute(
            text(
                "SELECT id, name, containerSize, containerUnit, ingredient_id "
                "FROM product ORDER BY id"
            )
        ).all()
        return ingredients, pantry_items, products

    with temp_engine.connect() as connection:
        state_after_first_run = _snapshot(connection)

    second_run_rows_affected = run_migration(temp_engine)

    assert all(count == 0 for count in second_run_rows_affected.values())
    with temp_engine.connect() as connection:
        state_after_second_run = _snapshot(connection)
    assert state_after_second_run == state_after_first_run


def test_run_migration_skips_statements_for_missing_columns(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
):
    # After F7 pantryitem has no containerUnit column; the script must skip that
    # statement instead of failing with "no such column".
    engine = create_engine(f"sqlite:///{tmp_path / 'post_f7.db'}")
    try:
        SQLModel.metadata.create_all(engine)
        with engine.begin() as connection:
            connection.execute(text("DROP TABLE pantryitem"))
            connection.execute(
                text(
                    "CREATE TABLE pantryitem "
                    "(qty FLOAT NOT NULL, id INTEGER NOT NULL, PRIMARY KEY (id))"
                )
            )
            connection.execute(
                text("INSERT INTO ingredient (name, volumeUnit) VALUES ('sugar', 'cm^3')")
            )

        rows_affected = run_migration(engine)
        with engine.connect() as connection:
            sugar_unit = connection.execute(
                text("SELECT volumeUnit FROM ingredient WHERE name = 'sugar'")
            ).scalar_one()
    finally:
        engine.dispose()

    assert rows_affected["pantryitem.containerUnit 'oz' -> 'ozm'"] == 0
    # The skip must not stop the loop: later and earlier statements still run.
    assert list(rows_affected) == [statement.label for statement in MIGRATION_STATEMENTS]
    assert rows_affected["ingredient.volumeUnit 'cm^3' -> 'cm³'"] == 1
    assert sugar_unit == "cm³"
    assert "skipped (no pantryitem.containerUnit column)" in capsys.readouterr().out


def test_run_migration_reports_a_missing_table_distinctly(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
):
    # A database with no product table at all is skipped as "no product table",
    # not misreported as a missing column; the other statements still run.
    engine = create_engine(f"sqlite:///{tmp_path / 'no_product.db'}")
    try:
        SQLModel.metadata.create_all(engine)
        with engine.begin() as connection:
            connection.execute(text("DROP TABLE pantryitem"))
            connection.execute(text("DROP TABLE product"))
            connection.execute(
                text("INSERT INTO ingredient (name, volumeUnit) VALUES ('sugar', 'cm^3')")
            )

        rows_affected = run_migration(engine)
    finally:
        engine.dispose()

    output = capsys.readouterr().out
    assert rows_affected["product.containerUnit 'each' -> 'ea'"] == 0
    assert rows_affected["pantryitem.containerUnit 'oz' -> 'ozm'"] == 0
    assert rows_affected["ingredient.volumeUnit 'cm^3' -> 'cm³'"] == 1
    assert "product.containerUnit 'each' -> 'ea': skipped (no product table)" in output
    assert "pantryitem.containerUnit 'oz' -> 'ozm': skipped (no pantryitem table)" in output
    assert "column)" not in output


def _create_backup_db_with_table(backup_path: Path) -> None:
    """Create a minimal real SQLite backup file holding one table."""
    with closing(sqlite3.connect(backup_path)) as connection:
        with connection:
            connection.execute("CREATE TABLE ingredient (id INTEGER PRIMARY KEY)")


def test_assert_recent_backup_exits_when_live_db_missing(tmp_path: Path):
    # Direct callers must get the clean sys.exit, not getmtime's
    # FileNotFoundError traceback, when the live DB itself is absent.
    backup_path = tmp_path / "M4I.db.bak"
    _create_backup_db_with_table(backup_path)

    with pytest.raises(SystemExit, match=r"M4I\.db not found"):
        assert_recent_backup(str(tmp_path / "M4I.db"), str(backup_path))


def test_assert_recent_backup_exits_when_backup_missing(tmp_path: Path):
    db_path = tmp_path / "M4I.db"
    db_path.touch()

    with pytest.raises(SystemExit, match="not found"):
        assert_recent_backup(str(db_path), str(tmp_path / "M4I.db.bak"))


def test_assert_recent_backup_exits_when_backup_stale(tmp_path: Path):
    db_path = tmp_path / "M4I.db"
    backup_path = tmp_path / "M4I.db.bak"
    backup_path.touch()
    db_path.touch()
    # Force the backup strictly older than the DB regardless of filesystem
    # timestamp granularity.
    stale_time = db_path.stat().st_mtime - 60
    os.utime(backup_path, (stale_time, stale_time))

    with pytest.raises(SystemExit, match="older than"):
        assert_recent_backup(str(db_path), str(backup_path))


def test_assert_recent_backup_exits_when_backup_not_sqlite(tmp_path: Path):
    db_path = tmp_path / "M4I.db"
    backup_path = tmp_path / "M4I.db.bak"
    db_path.touch()
    # A truncated/corrupt copy: fresh mtime, but not a SQLite file at all.
    backup_path.write_bytes(b"this is not a sqlite database, just 40 bytes of junk...")
    fresh_time = db_path.stat().st_mtime + 60
    os.utime(backup_path, (fresh_time, fresh_time))

    with pytest.raises(SystemExit, match="not a readable SQLite database"):
        assert_recent_backup(str(db_path), str(backup_path))


def test_assert_recent_backup_exits_when_backup_has_no_tables(tmp_path: Path):
    db_path = tmp_path / "M4I.db"
    backup_path = tmp_path / "M4I.db.bak"
    db_path.touch()
    # A zero-byte file is a valid-but-empty SQLite database (0 tables) — the
    # exact artifact an interrupted backup leaves behind.
    backup_path.touch()
    fresh_time = db_path.stat().st_mtime + 60
    os.utime(backup_path, (fresh_time, fresh_time))

    with pytest.raises(SystemExit, match="contains no tables"):
        assert_recent_backup(str(db_path), str(backup_path))


def test_assert_recent_backup_passes_with_fresh_backup(tmp_path: Path):
    db_path = tmp_path / "M4I.db"
    backup_path = tmp_path / "M4I.db.bak"
    db_path.touch()
    _create_backup_db_with_table(backup_path)
    fresh_time = db_path.stat().st_mtime + 60
    os.utime(backup_path, (fresh_time, fresh_time))

    assert_recent_backup(str(db_path), str(backup_path))


def test_assert_recent_backup_passes_with_uri_special_characters_in_path(tmp_path: Path):
    # The backup is opened via a `file:` URI, where '?', '#', and '%' carry
    # query/fragment/escape meaning. A path holding all three must still be
    # opened as a plain path — pinning the quote() encoding in
    # assert_recent_backup against a regression to an unencoded f-string,
    # which would truncate the path at '?', drop `mode=ro`, and create a
    # fresh empty database at the truncated path instead of reading the
    # backup (tripping the zero-table check).
    special_directory = tmp_path / "odd?dir#100%"
    special_directory.mkdir()
    db_path = special_directory / "M4I.db"
    backup_path = special_directory / "M4I.db.bak"
    db_path.touch()
    _create_backup_db_with_table(backup_path)
    fresh_time = db_path.stat().st_mtime + 60
    os.utime(backup_path, (fresh_time, fresh_time))

    assert_recent_backup(str(db_path), str(backup_path))
