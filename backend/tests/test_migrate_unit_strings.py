"""Tests for scripts/migrate_unit_strings.py against a throwaway temp DB.

Never touches the real M4I.db — each test builds its own SQLite file under
pytest's tmp_path, seeds it with the known-bad literal values the script
targets, and runs the importable run_migration(engine) against that file.
"""
from pathlib import Path

import pytest
from sqlalchemy import text
from sqlalchemy.engine import Engine
from sqlmodel import SQLModel, create_engine

from enums import volumeUnitsEnum
from models.ingredient import Ingredient  # noqa: F401 — registers the table with SQLModel.metadata
from scripts.migrate_unit_strings import run_migration


@pytest.fixture(name="temp_engine")
def temp_engine_fixture(tmp_path: Path):
    engine = create_engine(f"sqlite:///{tmp_path / 'throwaway.db'}")
    SQLModel.metadata.create_all(engine)
    with engine.begin() as connection:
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
    try:
        yield engine
    finally:
        engine.dispose()


def test_run_migration_normalizes_known_bad_volume_units(temp_engine: Engine):
    rows_affected = run_migration(temp_engine)

    assert rows_affected["ingredient.volumeUnit 'cm^3' -> 'cm³'"] == 3
    assert rows_affected["ingredient.volumeUnit 'ea' -> NULL"] == 1

    with temp_engine.connect() as connection:
        remaining = connection.execute(
            text("SELECT DISTINCT volumeUnit FROM ingredient WHERE volumeUnit IS NOT NULL")
        ).scalars().all()
    for value in remaining:
        assert volumeUnitsEnum(value).value == value


def test_run_migration_leaves_valid_and_null_rows_untouched(temp_engine: Engine):
    run_migration(temp_engine)

    with temp_engine.connect() as connection:
        cucumber_unit = connection.execute(
            text("SELECT volumeUnit FROM ingredient WHERE name = 'cucumber'")
        ).scalar_one()
        null_count = connection.execute(
            text("SELECT COUNT(*) FROM ingredient WHERE volumeUnit IS NULL")
        ).scalar_one()
        row_count = connection.execute(text("SELECT COUNT(*) FROM ingredient")).scalar_one()

    assert cucumber_unit == "cup"
    # egg's 'ea' joined mixed greens' pre-existing NULL; no rows created or deleted.
    assert null_count == 2
    assert row_count == 6
