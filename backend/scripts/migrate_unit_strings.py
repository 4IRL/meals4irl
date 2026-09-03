"""One-time, idempotent migration normalizing legacy unit strings in the live M4I.db.

Operator checklist — BEFORE running this script:

  1. Run the backup procedure from README.md's "Backups" section (SQLite online
     backup to ``backend/M4I.db.bak``, then open the ``.bak`` and list tables to
     confirm it restores) so a bad run can be rolled back. This precondition is
     enforced mechanically: the script refuses to run unless ``M4I.db.bak``
     exists and is newer than ``M4I.db``.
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

Run from ``backend/`` (matching the lifespan's DB path convention):

    .venv/bin/python scripts/migrate_unit_strings.py
"""
import os
import sys

from sqlalchemy import text
from sqlalchemy.engine import Engine
from sqlmodel import create_engine

# (label, SQL) pairs. Old-value literals must match the live rows byte for byte
# ('cm³' is the unicode superscript-3 form from enums.volumeUnitsEnum.CUBIC_CENTIMETERS).
# Raw text() execution is safe only because every value stays an in-file string
# literal; any future extension that takes values from data (config, CLI args,
# DB reads) must switch to text(...).bindparams(...) instead of interpolating.
MIGRATION_STATEMENTS: list[tuple[str, str]] = [
    (
        "ingredient.volumeUnit 'cm^3' -> 'cm³'",
        "UPDATE ingredient SET volumeUnit = 'cm³' WHERE volumeUnit = 'cm^3'",
    ),
    (
        "ingredient.volumeUnit 'ea' -> NULL",
        "UPDATE ingredient SET volumeUnit = NULL WHERE volumeUnit = 'ea'",
    ),
    # The seeded (now archived) strawberries pantry row was weight-measured, so its
    # ambiguous 'oz' maps to massUnitsEnum.OUNCES ('ozm'), not 'fl oz'. The live
    # DISTINCT queries (2026-08-27) found no other non-enum containerUnit value on
    # pantryitem ('fl oz', 'tbsp' otherwise) and none at all on product ('fl oz').
    (
        "pantryitem.containerUnit 'oz' -> 'ozm'",
        "UPDATE pantryitem SET containerUnit = 'ozm' WHERE containerUnit = 'oz'",
    ),
    # Defensive: the old ProductCreate default was the never-valid 'each'. The
    # 2026-08-27 DISTINCT check found no such product row, but this statement
    # makes that guarantee mechanical instead of point-in-time.
    (
        "product.containerUnit 'each' -> 'ea'",
        "UPDATE product SET containerUnit = 'ea' WHERE containerUnit = 'each'",
    ),
]


def assert_recent_backup(db_path: str = "M4I.db", backup_path: str = "M4I.db.bak") -> None:
    """Exit unless a backup newer than the live DB exists.

    Makes the README "Backups" procedure a hard precondition instead of a
    purely procedural habit: a missing or stale ``.bak`` aborts before any
    statement runs. The mtime comparison is deliberately strict — the backend
    touches ``M4I.db`` on every run, so an older ``.bak`` means the backup
    predates the data this script is about to rewrite.
    """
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


def run_migration(engine: Engine) -> dict[str, int]:
    """Run every migration statement, committing each independently.

    Returns a mapping of statement label -> rows affected, and prints the same.
    """
    rows_affected: dict[str, int] = {}
    for label, statement in MIGRATION_STATEMENTS:
        with engine.begin() as connection:
            result = connection.execute(text(statement))
            rows_affected[label] = result.rowcount
        print(f"{label}: {rows_affected[label]} row(s) affected")
    return rows_affected


if __name__ == "__main__":
    if not os.path.exists("M4I.db"):
        sys.exit(
            "M4I.db not found in the current directory. Run this script from "
            "backend/ (e.g. `.venv/bin/python scripts/migrate_unit_strings.py`) "
            "so it targets the real database file."
        )
    assert_recent_backup()
    run_migration(create_engine("sqlite:///M4I.db"))
