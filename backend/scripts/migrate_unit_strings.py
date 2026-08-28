"""One-time, idempotent migration normalizing legacy unit strings in the live M4I.db.

Operator checklist — BEFORE running this script:

  1. Run the backup procedure from README.md's "Backups" section (SQLite online
     backup to ``backend/M4I.db.bak``, then open the ``.bak`` and list tables to
     confirm it restores) so a bad run can be rolled back.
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
    # pantryitem ('fl oz', 'tbsp' otherwise) and none at all on product ('fl oz'),
    # so no product-table statement is needed.
    (
        "pantryitem.containerUnit 'oz' -> 'ozm'",
        "UPDATE pantryitem SET containerUnit = 'ozm' WHERE containerUnit = 'oz'",
    ),
]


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
    run_migration(create_engine("sqlite:///M4I.db"))
