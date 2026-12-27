"""One-time, idempotent migration normalizing legacy unit strings in the live M4I.db.

Operator checklist — BEFORE running this script:

  1. Run the backup procedure from README.md's "Backups" section (SQLite online
     backup to ``backend/M4I.db.bak``, then open the ``.bak`` and list tables to
     confirm it restores) so a bad run can be rolled back. This precondition is
     enforced mechanically: the script refuses to run unless ``M4I.db.bak``
     exists, is newer than ``M4I.db``, and opens as a SQLite database holding
     at least one table.
  2. Run the DISTINCT queries from ``plans/units/unit-conversion-service.md``
     Steps 2-3 (``SELECT DISTINCT massUnit/volumeUnit FROM ingredient ...``,
     ``SELECT DISTINCT containerUnit FROM pantryitem/product``) and confirm the
     statements below cover every non-enum value found — extend
     ``MIGRATION_STATEMENTS`` first if they don't.
  3. Run this script before starting the backend on a database that may hold
     pre-migration values — the model's enum-typed columns raise on reading
     unmigrated legacy literals.

Each ``UPDATE`` statement is executed and committed independently — no single
shared transaction spans the whole script. This is safe to re-run after a
partial failure (e.g. the script erroring out partway through) because every
statement's ``WHERE column = '<old-value>'`` clause only matches rows still
carrying the literal old value; rows a prior run already migrated no longer
match and are simply skipped as no-ops, making the script idempotent end to end.

A statement whose table or column no longer exists is skipped (0 rows, with a
"skipped (no <table> table)" or "skipped (no <table>.<column> column)" line)
instead of failing. After F7 the pantryitem statement is such a no-op skip, since
``pantryitem.containerUnit`` moved to the Product. It stays because a pre-F18
database runs this script before ``scripts.rebuild_pantryitem_table``, whose
recorded fixes expect the strawberries row's ``'oz'`` already normalized to
``'ozm'``.

An ``'ea'`` ``volumeUnit`` is no longer normalized: F31 made it a valid unit
(the denominator of a mass-per-``ea`` density).

Run from ``backend/`` (matching the lifespan's DB path convention):

    .venv/bin/python scripts/migrate_unit_strings.py

With ``M4I_DB_PATH`` set (the deployed container sets it), this and the rebuild scripts act
on that file, and on the ``.bak`` beside it, instead.
"""
import os
import sqlite3
import sys
from collections.abc import Mapping
from contextlib import closing
from typing import NamedTuple
from urllib.parse import quote

from sqlalchemy import text
from sqlalchemy.engine import Connection, Engine
from sqlmodel import create_engine


class MigrationStatement(NamedTuple):
    """One UPDATE, with the ``table``/``column`` it targets named explicitly.

    ``table`` and ``column`` decide whether the statement is skipped; ``label`` is
    only the human-readable key for the printed line and the returned counts.
    """

    table: str
    column: str
    label: str
    sql: str


# Old-value literals must match the live rows byte for byte
# ('cm³' is the unicode superscript-3 form from enums.volumeUnitsEnum.CUBIC_CENTIMETERS).
# Raw text() execution is safe only because every value stays an in-file string
# literal; any future extension that takes values from data (config, CLI args,
# DB reads) must switch to text(...).bindparams(...) instead of interpolating.
MIGRATION_STATEMENTS: list[MigrationStatement] = [
    MigrationStatement(
        "ingredient",
        "volumeUnit",
        "ingredient.volumeUnit 'cm^3' -> 'cm³'",
        "UPDATE ingredient SET volumeUnit = 'cm³' WHERE volumeUnit = 'cm^3'",
    ),
    # F31 made 'ea' a valid volumeUnit (mass-per-'ea' density), so it is no longer normalized away.
    # The seeded (now archived) strawberries pantry row was weight-measured, so its
    # ambiguous 'oz' maps to massUnitsEnum.OUNCES ('ozm'), not 'fl oz'. The live
    # DISTINCT queries (2026-08-27) found no other non-enum containerUnit value on
    # pantryitem ('fl oz', 'tbsp' otherwise) and none at all on product ('fl oz').
    # Kept after F7; the module docstring says why.
    MigrationStatement(
        "pantryitem",
        "containerUnit",
        "pantryitem.containerUnit 'oz' -> 'ozm'",
        "UPDATE pantryitem SET containerUnit = 'ozm' WHERE containerUnit = 'oz'",
    ),
    # Defensive: the old ProductCreate default was the never-valid 'each'. The
    # 2026-08-27 DISTINCT check found no such product row, but this statement
    # makes that guarantee mechanical instead of point-in-time.
    MigrationStatement(
        "product",
        "containerUnit",
        "product.containerUnit 'each' -> 'ea'",
        "UPDATE product SET containerUnit = 'ea' WHERE containerUnit = 'each'",
    ),
]


def target_db_path(env: Mapping[str, str] = os.environ) -> str:
    """The database the scripts act on: M4I_DB_PATH when set (the container sets it), else
    ``M4I.db`` in the current directory."""
    return env.get("M4I_DB_PATH", "").strip() or "M4I.db"


def require_target_db(run_hint: str) -> str:
    """Return ``target_db_path()``, exiting when no file is there."""
    db_path = target_db_path()
    if os.path.exists(db_path):
        return db_path
    if db_path != "M4I.db":
        sys.exit(f"{db_path} (from M4I_DB_PATH) not found.")
    sys.exit(f"M4I.db not found in the current directory. {run_hint}")


def assert_recent_backup(db_path: str = "M4I.db", backup_path: str = "M4I.db.bak") -> None:
    """Exit unless a fresh, readable backup of the live DB exists.

    Makes the README "Backups" procedure a hard precondition instead of a
    purely procedural habit: a missing or stale ``.bak`` aborts before any
    statement runs. The mtime comparison is deliberately strict — the backend
    touches ``M4I.db`` on every run, so an older ``.bak`` means the backup
    predates the data this script is about to rewrite.

    A fresh mtime alone can't distinguish a usable backup from one left behind
    by an interrupted copy, so the backup is also opened read-only and its
    ``sqlite_master`` counted: a file SQLite can't read, or one holding zero
    tables, aborts the same way a missing backup does.
    """
    if not os.path.exists(db_path):
        # Guarded here (not only in __main__) so direct callers get the same
        # clean exit instead of getmtime's FileNotFoundError traceback.
        sys.exit(
            f"{db_path} not found. Run this script from backend/ (e.g. "
            "`.venv/bin/python scripts/migrate_unit_strings.py`) so it "
            "targets the real database file."
        )
    if not os.path.exists(backup_path):
        sys.exit(
            f"{backup_path} not found. Run the SQLite online backup from "
            "README.md's \"Backups\" section before migrating, so a bad run "
            "can be rolled back."
        )
    if os.path.getmtime(backup_path) < os.path.getmtime(db_path):
        sys.exit(
            f"{backup_path} is older than {db_path}. Re-run the SQLite online "
            "backup from README.md's \"Backups\" section so the rollback copy "
            "reflects the current database."
        )
    try:
        # closing() rather than the connect() context manager: the latter only
        # manages transactions, never the underlying file handle. The path is
        # percent-encoded so URI-special characters ('?', '#', '%') in a
        # caller-supplied path can't be misparsed as query/fragment parts.
        with closing(
            sqlite3.connect(f"file:{quote(os.path.abspath(backup_path))}?mode=ro", uri=True)
        ) as connection:
            table_count = connection.execute(
                "SELECT count(*) FROM sqlite_master"
            ).fetchone()[0]
    except sqlite3.Error as error:
        sys.exit(
            f"{backup_path} is not a readable SQLite database ({error}). "
            "Re-run the SQLite online backup from README.md's \"Backups\" "
            "section — the current file cannot serve as a rollback copy."
        )
    if table_count == 0:
        sys.exit(
            f"{backup_path} contains no tables. Re-run the SQLite online "
            "backup from README.md's \"Backups\" section — an empty file "
            "cannot serve as a rollback copy."
        )


def _table_columns(connection: Connection, table: str) -> set[str]:
    """Lower-cased column names of ``table``; empty if the table does not exist.

    ``table`` is interpolated into the PRAGMA, which takes no bind parameters; it is
    safe only because it always comes from the in-file MIGRATION_STATEMENTS entries.
    """
    table_columns = connection.execute(text(f"PRAGMA table_info({table})")).all()
    return {table_column[1].lower() for table_column in table_columns}


def run_migration(engine: Engine) -> dict[str, int]:
    """Run every migration statement, committing each independently.

    A statement whose table or column no longer exists is skipped and recorded as
    0 rows. Returns a mapping of statement label -> rows affected, and prints the same.
    """
    rows_affected: dict[str, int] = {}
    for statement in MIGRATION_STATEMENTS:
        with engine.begin() as connection:
            table_columns = _table_columns(connection, statement.table)
            if not table_columns:
                skip_reason = f"no {statement.table} table"
            elif statement.column.lower() not in table_columns:
                skip_reason = f"no {statement.table}.{statement.column} column"
            else:
                skip_reason = None
            if skip_reason is not None:
                rows_affected[statement.label] = 0
                print(f"{statement.label}: skipped ({skip_reason})")
                continue
            result = connection.execute(text(statement.sql))
            rows_affected[statement.label] = result.rowcount
        print(f"{statement.label}: {rows_affected[statement.label]} row(s) affected")
    return rows_affected


if __name__ == "__main__":
    target = require_target_db(
        "Run this script from backend/ (e.g. `.venv/bin/python scripts/migrate_unit_strings.py`) "
        "so it targets the real database file."
    )
    assert_recent_backup(target, f"{target}.bak")
    run_migration(create_engine(f"sqlite:///{target}"))
