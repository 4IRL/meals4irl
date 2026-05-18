import logging

import pytest
from sqlalchemy import Engine, text
from sqlmodel import SQLModel, create_engine
from sqlmodel.pool import StaticPool

from app import LEGACY_TABLE_NAMES, check_for_legacy_tables


@pytest.fixture(name="fresh_engine")
def fresh_engine_fixture():
    fresh_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(fresh_engine)
    try:
        yield fresh_engine
    finally:
        fresh_engine.dispose()


def _create_legacy_table(engine: Engine, table_name: str) -> None:
    # Whitelist-check: f-string interpolation into raw SQL is only safe here because the caller
    # passes a name from LEGACY_TABLE_NAMES. Do NOT copy this pattern to non-test code.
    assert table_name in LEGACY_TABLE_NAMES
    with engine.connect() as connection:
        connection.execute(text(f"CREATE TABLE {table_name} (id INTEGER PRIMARY KEY)"))
        connection.commit()


def test_no_legacy_tables_logs_nothing(fresh_engine, caplog):
    with caplog.at_level(logging.ERROR, logger="uvicorn"):
        check_for_legacy_tables(fresh_engine)
    assert not [record for record in caplog.records if record.levelno == logging.ERROR]


def test_legacy_recipe_ingredient_is_reported(fresh_engine, caplog):
    _create_legacy_table(fresh_engine, "recipe_ingredient")
    with caplog.at_level(logging.ERROR, logger="uvicorn"):
        check_for_legacy_tables(fresh_engine)
    errors = [record for record in caplog.records if record.levelno == logging.ERROR]
    assert len(errors) == 1
    assert "recipe_ingredient" in errors[0].getMessage()


def test_legacy_recipe_instruction_is_reported(fresh_engine, caplog):
    _create_legacy_table(fresh_engine, "recipe_instruction")
    with caplog.at_level(logging.ERROR, logger="uvicorn"):
        check_for_legacy_tables(fresh_engine)
    errors = [record for record in caplog.records if record.levelno == logging.ERROR]
    assert len(errors) == 1
    assert "recipe_instruction" in errors[0].getMessage()


def test_both_legacy_tables_are_reported_in_one_message(fresh_engine, caplog):
    _create_legacy_table(fresh_engine, "recipe_ingredient")
    _create_legacy_table(fresh_engine, "recipe_instruction")
    with caplog.at_level(logging.ERROR, logger="uvicorn"):
        check_for_legacy_tables(fresh_engine)
    errors = [record for record in caplog.records if record.levelno == logging.ERROR]
    assert len(errors) == 1
    message = errors[0].getMessage()
    assert "recipe_ingredient" in message
    assert "recipe_instruction" in message
