"""One-time, idempotent rebuild giving the live ``recipe`` and ``mealplan`` tables their F29 shape.

What it does: it adds ``recipe.abbreviation`` (nullable, not unique) and ``mealplan.leftover``
(NOT NULL, copied as 0), and it restores ``recipe``'s ``UNIQUE(title)``, which the live table
never got. Every surviving row keeps its id.

Data policy (owner, 2026-10-21): the existing data is conformed to the new schema instead of
aborting, and every change is printed. Extra columns, indexes and triggers on ``recipe`` or
``mealplan`` are dropped. Duplicate recipe titles are merged into the lowest id: the
duplicates' meal plans are repointed to it, and the duplicate recipes are dropped together with
their own ingredient links (and, when the F8 ``recipeingredientsubstitute`` table exists, those
links' substitute rows) and instructions. It still aborts unchanged on what it cannot
conform: a partial state, a missing table or legacy column, or a failed ``foreign_key_check``
or row-count check.

Operator checklist:

  1. Back up per README.md's "Backups" section (SQLite online backup to
     ``backend/M4I.db.bak``). This is enforced inside ``rebuild_recipe_mealplan_tables``
     itself, so a direct caller gets it too: before its first write it refuses to change the
     database unless ``<db_path>.bak`` exists, is newer than ``db_path`` and opens as a
     SQLite database holding at least one table (``assert_recent_backup``).
  2. Run from ``backend/`` as a module, **before** starting the backend:

         .venv/bin/python -m scripts.rebuild_recipe_mealplan_tables

     The file form (``python scripts/rebuild_recipe_mealplan_tables.py``) fails with
     ``ModuleNotFoundError: No module named 'scripts'`` on the ``scripts.`` import.
  3. It is idempotent: a re-run on a rebuilt database prints "already rebuilt" and
     needs no fresh backup, because it writes nothing.

The merge and both rebuilds run in one transaction with ``foreign_keys`` OFF (set before
``BEGIN``, since SQLite ignores the pragma inside a transaction); ``PRAGMA foreign_key_check``
and the row count checks run before ``COMMIT``, and any failure rolls back, leaving the
database unchanged.

The DDL below is hand-written and frozen: a migration must not follow later model edits.
Once this script has run against a live database, the recipe/mealplan DDL and the Recipe and
MealPlan model columns are frozen; changing them needs a new rebuild script.
"""
import os
import sqlite3
import sys
from contextlib import closing
from typing import Literal
from urllib.parse import quote

from scripts.migrate_unit_strings import assert_recent_backup

# Exactly the text create_all emits for Recipe (sqlite dialect, 2026-10-21), with the table
# named recipe_new for the copy-then-rename.
RECIPE_NEW_DDL = (
    "CREATE TABLE recipe_new (\n\ttitle VARCHAR NOT NULL, \n\t\"lastAssigned\" DATE, "
    "\n\tnotes VARCHAR, \n\trecipe_kind_id INTEGER NOT NULL, \n\tabbreviation VARCHAR, "
    "\n\tid INTEGER NOT NULL, \n\tPRIMARY KEY (id), \n\tUNIQUE (title), "
    "\n\tFOREIGN KEY(recipe_kind_id) REFERENCES recipekind (id)\n)"
)
# Exactly the text create_all emits for MealPlan (sqlite dialect, 2026-10-21), with the table
# named mealplan_new for the copy-then-rename.
MEALPLAN_NEW_DDL = (
    "CREATE TABLE mealplan_new (\n\tdate DATE NOT NULL, \n\t\"mealOfDay\" VARCHAR NOT NULL, "
    "\n\tuser_id INTEGER NOT NULL, \n\trecipe_id INTEGER NOT NULL, \n\tleftover BOOLEAN NOT NULL, "
    "\n\tid INTEGER NOT NULL, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(user_id) REFERENCES user (id), "
    "\n\tFOREIGN KEY(recipe_id) REFERENCES recipe (id)\n)"
)
RECIPE_LEGACY_COLUMNS = ("title", "lastAssigned", "notes", "recipe_kind_id", "id")
MEALPLAN_LEGACY_COLUMNS = ("date", "mealOfDay", "user_id", "recipe_id", "id")
CHILD_TABLES = ("recipeingredientlink", "recipeinstruction")
# F8's per-line substitutes key on recipeingredientlink.id. With foreign_keys OFF its ON DELETE
# CASCADE does not fire, so the merge deletes a duplicate's substitute rows itself, before the
# link rows, when the table exists (a database migrated before F8 merged has none).
SUBSTITUTE_TABLE = "recipeingredientsubstitute"


def _quoted(columns: tuple[str, ...]) -> str:
    return ", ".join(f'"{column}"' for column in columns)


def recipe_mealplan_rebuild_state(db_path: str) -> Literal["legacy", "rebuilt", "partial"]:
    """Read (never write) which shape the recipe and mealplan tables have.

    Opened read-only through a URI so a missing file is never created.
    """
    with closing(
        sqlite3.connect(f"file:{quote(os.path.abspath(db_path))}?mode=ro", uri=True)
    ) as connection:
        column_names = {
            table: {row[1] for row in connection.execute(f"PRAGMA table_info({table})")}
            for table in ("recipe", "mealplan")
        }
    for table, columns in column_names.items():
        if not columns:
            raise RuntimeError(f"{db_path} has no {table} table; nothing to rebuild")
    has_abbreviation = "abbreviation" in column_names["recipe"]
    has_leftover = "leftover" in column_names["mealplan"]
    if has_abbreviation and has_leftover:
        return "rebuilt"
    if not has_abbreviation and not has_leftover:
        return "legacy"
    return "partial"


def _count(connection: sqlite3.Connection, table: str) -> int:
    return connection.execute(f"SELECT count(*) FROM {table}").fetchone()[0]


def rebuild_recipe_mealplan_tables(db_path: str) -> bool:
    """Conform the data, then rebuild recipe and mealplan into their F29 shape.

    Returns True if it rebuilt, False if already done. Before any write it exits (SystemExit,
    via ``assert_recent_backup``) unless a fresh ``<db_path>.bak`` exists; the no-op and the
    read-only refusals need no backup.
    """
    state = recipe_mealplan_rebuild_state(db_path)
    if state == "rebuilt":
        print("recipe, mealplan: already rebuilt, nothing to do")
        return False
    if state == "partial":
        raise RuntimeError(
            "recipe/mealplan are in a partial state (one new column present); restore M4I.db.bak"
        )
    # The gate lives here, not only in main(), so a direct caller cannot skip it; a no-op
    # (above) writes nothing and needs no fresh backup.
    assert_recent_backup(db_path, f"{db_path}.bak")

    # Autocommit mode, so the PRAGMA below runs outside any transaction and BEGIN is explicit.
    connection = sqlite3.connect(db_path, isolation_level=None)
    try:
        connection.execute("PRAGMA foreign_keys = OFF")
        if connection.execute("PRAGMA foreign_keys").fetchone()[0] != 0:
            raise RuntimeError("could not turn foreign_keys off; nothing changed")

        # The state was read on a separate read-only connection before BEGIN and is not
        # re-checked here. Accepted (owner, dd-261021-032) because the backend is confirmed
        # stopped during the migration; a new column appearing in the gap would be dropped as
        # extra rather than refused as partial.
        connection.execute("BEGIN IMMEDIATE")
        has_substitute_table = (
            connection.execute(
                "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
                (SUBSTITUTE_TABLE,),
            ).fetchone()
            is not None
        )
        counted_tables = ("recipe", "mealplan", *CHILD_TABLES) + (
            (SUBSTITUTE_TABLE,) if has_substitute_table else ()
        )
        old_counts = {table: _count(connection, table) for table in counted_tables}

        # 1. Columns: a missing legacy column aborts; an extra one is left behind by the copy.
        dropped_columns: list[str] = []
        for table, legacy_columns in (
            ("recipe", RECIPE_LEGACY_COLUMNS),
            ("mealplan", MEALPLAN_LEGACY_COLUMNS),
        ):
            actual_columns = [row[1] for row in connection.execute(f"PRAGMA table_info({table})")]
            missing = set(legacy_columns) - set(actual_columns)
            if missing:
                raise RuntimeError(
                    f"{table} is missing legacy columns {sorted(missing)}; rolled back"
                )
            dropped_columns.extend(
                f"{table}.{column}" for column in actual_columns if column not in legacy_columns
            )

        # 2. Stray indexes and triggers are dropped now, before item 3's merge DML, so a stray
        # trigger cannot fire and a stray unique index cannot block the repoint (owner,
        # dd-261021-031). sql IS NOT NULL skips the sqlite_autoindex_* of a main-era
        # UNIQUE(title), which the frozen DDL recreates.
        stray_objects = connection.execute(
            "SELECT type, name FROM sqlite_master WHERE type IN ('index', 'trigger') "
            "AND tbl_name IN ('recipe', 'mealplan') AND sql IS NOT NULL ORDER BY name"
        ).fetchall()
        for object_type, name in stray_objects:
            quoted_name = '"' + name.replace('"', '""') + '"'
            connection.execute(f"DROP {object_type.upper()} {quoted_name}")
        dropped_objects = [name for _, name in stray_objects]

        # 3. Duplicate titles merge into the lowest id: meal plans are repointed, and the
        # duplicates' own ingredient links (with their substitute rows) and instructions are
        # deleted.
        merged: dict[str, tuple[int, list[int]]] = {}
        deleted_child_rows = dict.fromkeys(CHILD_TABLES, 0)
        deleted_substitute_rows = 0
        duplicate_groups = connection.execute(
            "SELECT title, min(id), group_concat(id) FROM recipe GROUP BY title "
            "HAVING count(*) > 1 ORDER BY title"
        ).fetchall()
        for title, keeper, grouped_ids in duplicate_groups:
            group_ids = [int(recipe_id) for recipe_id in grouped_ids.split(",")]
            dupes = sorted(recipe_id for recipe_id in group_ids if recipe_id != keeper)
            for dupe in dupes:
                connection.execute(
                    "UPDATE mealplan SET recipe_id = ? WHERE recipe_id = ?", (keeper, dupe)
                )
                if has_substitute_table:
                    cursor = connection.execute(
                        f"DELETE FROM {SUBSTITUTE_TABLE} WHERE recipe_ingredient_id IN "
                        "(SELECT id FROM recipeingredientlink WHERE recipe_id = ?)",
                        (dupe,),
                    )
                    deleted_substitute_rows += cursor.rowcount
                for child_table in CHILD_TABLES:
                    cursor = connection.execute(
                        f"DELETE FROM {child_table} WHERE recipe_id = ?", (dupe,)
                    )
                    deleted_child_rows[child_table] += cursor.rowcount
            merged[title] = (keeper, dupes)
        all_dupes = [dupe for _, dupes in merged.values() for dupe in dupes]
        where_clause = (
            f" WHERE id NOT IN ({', '.join('?' for _ in all_dupes)})" if all_dupes else ""
        )

        # 4. Rebuild recipe, leaving the merged duplicates and any extra columns behind.
        recipe_columns = _quoted(RECIPE_LEGACY_COLUMNS)
        connection.execute(RECIPE_NEW_DDL)
        connection.execute(
            f"INSERT INTO recipe_new ({recipe_columns}) SELECT {recipe_columns} FROM recipe"
            f"{where_clause}",
            all_dupes,
        )
        connection.execute("DROP TABLE recipe")
        connection.execute("ALTER TABLE recipe_new RENAME TO recipe")

        # 5. Rebuild mealplan; leftover has no DEFAULT clause, so the copy supplies 0.
        mealplan_columns = _quoted(MEALPLAN_LEGACY_COLUMNS)
        connection.execute(MEALPLAN_NEW_DDL)
        connection.execute(
            f'INSERT INTO mealplan_new ({mealplan_columns}, "leftover") '
            f"SELECT {mealplan_columns}, 0 FROM mealplan"
        )
        connection.execute("DROP TABLE mealplan")
        connection.execute("ALTER TABLE mealplan_new RENAME TO mealplan")

        # 6. Checks, before COMMIT.
        violations = connection.execute("PRAGMA foreign_key_check").fetchall()
        if violations:
            raise RuntimeError(f"foreign_key_check failed after rebuild: {violations}; rolled back")
        expected_counts = {
            "recipe": old_counts["recipe"] - len(all_dupes),
            "mealplan": old_counts["mealplan"],
            **{
                child_table: old_counts[child_table] - deleted_child_rows[child_table]
                for child_table in CHILD_TABLES
            },
        }
        if has_substitute_table:
            expected_counts[SUBSTITUTE_TABLE] = (
                old_counts[SUBSTITUTE_TABLE] - deleted_substitute_rows
            )
        new_counts = {table: _count(connection, table) for table in expected_counts}
        for table, expected in expected_counts.items():
            if new_counts[table] != expected:
                raise RuntimeError(
                    f"{table} row count changed {old_counts[table]} -> {new_counts[table]}, "
                    f"expected {expected}; rolled back"
                )

        # 7. Commit, then report every change made to the data.
        connection.execute("COMMIT")
        if dropped_columns:
            print(f"recipe, mealplan: dropped columns {dropped_columns}")
        if dropped_objects:
            print(f"recipe, mealplan: dropped indexes/triggers {dropped_objects}")
        for title, (keeper, dupes) in merged.items():
            print(f"recipe: merged duplicate titles {title!r}: kept {keeper}, dropped {dupes}")
        if deleted_substitute_rows:
            print(
                f"{SUBSTITUTE_TABLE}: deleted {deleted_substitute_rows} substitute rows of the "
                "merged duplicates' ingredient links"
            )
        print(
            f"recipe, mealplan: rebuilt ({new_counts['recipe']} recipes, "
            f"{new_counts['mealplan']} meal plans copied)"
        )
        return True
    finally:
        try:
            if connection.in_transaction:
                try:
                    connection.execute("ROLLBACK")
                except sqlite3.Error:
                    # A failing rollback must not mask the original exception; closing the
                    # connection discards the uncommitted transaction anyway.
                    pass
        finally:
            # foreign_keys is per-connection, so closing is the re-enable; the backend's own
            # connections always turn it on (database.enable_sqlite_foreign_keys).
            connection.close()


def main() -> None:
    """Check DB present; rebuild_recipe_mealplan_tables owns the state checks and backup gate."""
    if not os.path.exists("M4I.db"):
        sys.exit(
            "M4I.db not found in the current directory. Run from backend/ as "
            ".venv/bin/python -m scripts.rebuild_recipe_mealplan_tables."
        )
    rebuild_recipe_mealplan_tables("M4I.db")


if __name__ == "__main__":
    main()
