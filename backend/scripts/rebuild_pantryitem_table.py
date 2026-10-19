"""One-time, idempotent table rebuild giving the live ``pantryitem`` table its F7 shape.

It first applies four owner-approved data fixes, then rebuilds ``pantryitem`` keeping only
``qty``, ``expiryDate``, ``listed``, a now-required ``product_id``, ``room_id``, ``id`` and
``lastStocked``, so every row keeps its id. ``ingredient_id``, ``containerSize``,
``containerUnit``, ``store`` and ``brand`` are dropped: the Product governs them. The fixes:

  1. Product #3 (Sweet Cream Butter) becomes ``32 tbsp``, and row 6 moves from the duplicate
     Product #4 to Product #3 (Product #4 keeps its row and ends with no pantry rows).
  2-4. Rows 1-3, which have no Product, each get a new barcode-less Product built from the
     row's size, unit and brand and linked to the row's ingredient.

The fixes are keyed to the live household DB's recorded rows (read 2026-10-18). Each fixed row
must still hold its recorded values; any other database aborts unchanged, and the abort lists
every mismatch.

Operator checklist:

  1. Back up per README.md's "Backups" section (SQLite online backup to
     ``backend/M4I.db.bak``). This is enforced inside ``rebuild_pantryitem_table`` itself,
     so a direct caller gets it too: before its first write it refuses to change the
     database unless ``<db_path>.bak`` exists, is newer than ``db_path`` and opens as a
     SQLite database holding at least one table (``assert_recent_backup``).
  2. Run from ``backend/`` as a module, **before** starting the backend:

         .venv/bin/python -m scripts.rebuild_pantryitem_table

     The file form (``python scripts/rebuild_pantryitem_table.py``) fails with
     ``ModuleNotFoundError: No module named 'scripts'`` on the ``scripts.`` import.
     On a legacy copy, run ``scripts.migrate_unit_strings`` and
     ``scripts.rebuild_product_table`` first: this script requires ``product`` in its F18 shape.
  3. It is idempotent: a re-run on a rebuilt database prints "already rebuilt" and
     needs no fresh backup, because it writes nothing.

The fixes and the rebuild run in one transaction with ``foreign_keys`` OFF (set before
``BEGIN``, since SQLite ignores the pragma inside a transaction); ``PRAGMA foreign_key_check``
and the row count checks run before ``COMMIT``, and any failure rolls back, leaving the
database unchanged.

The DDL below is hand-written and frozen: a migration must not follow later model edits.
Once this script has run against a live database, the pantryitem DDL and the PantryItem
model columns are frozen; changing them needs a new rebuild script.
"""
import os
import sqlite3
import sys
from contextlib import closing
from typing import Literal
from urllib.parse import quote

from scripts.migrate_unit_strings import assert_recent_backup
from scripts.rebuild_product_table import product_rebuild_state

# Exactly the text create_all emits for the slimmed PantryItem (sqlite dialect, 2026-10-18),
# with the table named pantryitem_new for the copy-then-rename.
PANTRYITEM_NEW_DDL = (
    "CREATE TABLE pantryitem_new (\n\tqty FLOAT NOT NULL, \n\t\"expiryDate\" DATE, "
    "\n\tlisted BOOLEAN NOT NULL, \n\tproduct_id INTEGER NOT NULL, \n\troom_id INTEGER, "
    "\n\tid INTEGER NOT NULL, \n\t\"lastStocked\" DATE NOT NULL, \n\tPRIMARY KEY (id), "
    "\n\tFOREIGN KEY(product_id) REFERENCES product (id), "
    "\n\tFOREIGN KEY(room_id) REFERENCES room (id)\n)"
)
LEGACY_COLUMNS = (
    "qty", "containerSize", "containerUnit", "brand", "store", "expiryDate", "listed",
    "ingredient_id", "product_id", "room_id", "id", "lastStocked",
)
DROPPED_COLUMNS = {"containerSize", "containerUnit", "brand", "store", "ingredient_id"}
COPIED_COLUMNS = ("qty", "expiryDate", "listed", "product_id", "room_id", "id", "lastStocked")
BUTTER_PRODUCT_ID, DUPLICATE_BUTTER_PRODUCT_ID, REPOINTED_ROW_ID = 3, 4, 6
# Recorded live state (read-only, 2026-10-18). pantry id -> (product_id, ingredient name,
# containerSize, containerUnit, brand).
FIX_ROWS = {
    1: (None, "strawberries", 8.0, "ozm", None),
    2: (None, "sauce", 24.0, "fl oz", "Ragu"),
    3: (None, "butter", 8.0, "tbsp", "Kerrygold"),
    REPOINTED_ROW_ID: (DUPLICATE_BUTTER_PRODUCT_ID, "Butter", 32.0, "tbsp", "GIANT"),
}
# product id -> (name, brand, containerSize, containerUnit) before the fixes.
FIX_PRODUCTS = {
    BUTTER_PRODUCT_ID: ("Sweet Cream Butter", "GIANT", 1.0, "ea"),
    DUPLICATE_BUTTER_PRODUCT_ID: ("Sweet Cream Butter", "GIANT", 1.0, "ea"),
}
# pantry id -> (name, brand, containerSize, containerUnit) of the barcode-less Product it gets.
NEW_PRODUCTS = {
    1: ("Strawberries", None, 8.0, "ozm"),
    2: ("Ragu", "Ragu", 24.0, "fl oz"),
    3: ("Kerrygold butter", "Kerrygold", 8.0, "tbsp"),
}
BUTTER_SIZE = (32.0, "tbsp")
# The one tolerated row/Product size disagreement: archived row 5 recorded 1 ea on Product 3.
KNOWN_SIZE_MISMATCHES = {5: (3, 1.0, "ea")}
# The one tolerated ingredient link change: pantry id -> (row ingredient_id, Product
# ingredient_id). Row 6 recorded ingredient 44 ("Butter") and is repointed to Product 3, whose
# ingredient is 4 ("butter"); the row's own link is dropped in favour of the Product's.
KNOWN_INGREDIENT_CHANGES = {REPOINTED_ROW_ID: (44, 4)}


def pantryitem_rebuild_state(db_path: str) -> Literal["legacy", "rebuilt", "partial"]:
    """Read (never write) which shape the pantryitem table has.

    Opened read-only through a URI so a missing file is never created.
    """
    with closing(
        sqlite3.connect(f"file:{quote(os.path.abspath(db_path))}?mode=ro", uri=True)
    ) as connection:
        column_names = {row[1] for row in connection.execute("PRAGMA table_info(pantryitem)")}
    if not column_names:
        raise RuntimeError(f"{db_path} has no pantryitem table; nothing to rebuild")
    present = column_names & DROPPED_COLUMNS
    if not present:
        return "rebuilt"
    if present == DROPPED_COLUMNS:
        return "legacy"
    return "partial"


def _fix_precondition_failures(connection: sqlite3.Connection) -> list[str]:
    """One message per fixed row or Product that is missing or no longer holds its recorded values."""
    failures = []
    for pantry_id, expected in FIX_ROWS.items():
        found = connection.execute(
            'SELECT p.product_id, i.name, p."containerSize", p."containerUnit", p.brand '
            "FROM pantryitem p LEFT JOIN ingredient i ON i.id = p.ingredient_id WHERE p.id = ?",
            (pantry_id,),
        ).fetchone()
        if found != expected:
            failures.append(f"pantryitem {pantry_id}: expected {expected}, found {found}")
    for product_id, expected in FIX_PRODUCTS.items():
        found = connection.execute(
            'SELECT name, brand, "containerSize", "containerUnit" FROM product WHERE id = ?',
            (product_id,),
        ).fetchone()
        if found != expected:
            failures.append(f"product {product_id}: expected {expected}, found {found}")
    return failures


def _apply_data_fixes(connection: sqlite3.Connection) -> int:
    """Apply the four recorded fixes; returns the number of Products created."""
    connection.execute(
        'UPDATE product SET "containerSize" = ?, "containerUnit" = ? WHERE id = ?',
        (*BUTTER_SIZE, BUTTER_PRODUCT_ID),
    )
    connection.execute(
        "UPDATE pantryitem SET product_id = ? WHERE id = ?", (BUTTER_PRODUCT_ID, REPOINTED_ROW_ID)
    )
    for pantry_id, (name, brand, container_size, container_unit) in NEW_PRODUCTS.items():
        (ingredient_id,) = connection.execute(
            "SELECT ingredient_id FROM pantryitem WHERE id = ?", (pantry_id,)
        ).fetchone()
        cursor = connection.execute(
            'INSERT INTO product (barcode, format, name, brand, description, "containerSize", '
            '"containerUnit", ingredient_id, store_id, "storeOrder") '
            "VALUES (NULL, NULL, ?, ?, NULL, ?, ?, ?, NULL, NULL)",
            (name, brand, container_size, container_unit, ingredient_id),
        )
        connection.execute(
            "UPDATE pantryitem SET product_id = ? WHERE id = ?", (cursor.lastrowid, pantry_id)
        )
    return len(NEW_PRODUCTS)


def _size_mismatches(connection: sqlite3.Connection) -> list[str]:
    """Rows whose recorded size/unit disagree with their Product's, beyond the known one."""
    mismatches = []
    # Rows already accounted for: tolerated as the known mismatch, or reported as a new one.
    accounted_ids = set()
    rows = connection.execute(
        'SELECT p.id, p.product_id, p."containerSize", p."containerUnit", pr."containerSize", '
        'pr."containerUnit" FROM pantryitem p JOIN product pr ON pr.id = p.product_id ORDER BY p.id'
    )
    for pantry_id, product_id, size, unit, product_size, product_unit in rows:
        if (size, unit) == (product_size, product_unit):
            continue
        accounted_ids.add(pantry_id)
        if KNOWN_SIZE_MISMATCHES.get(pantry_id) != (product_id, size, unit):
            mismatches.append(
                f"pantryitem {pantry_id} ({size} {unit}) disagrees with product {product_id} "
                f"({product_size} {product_unit})"
            )
    # A known mismatch that now agrees (or whose row is gone) means the recorded state drifted.
    for pantry_id, (product_id, size, unit) in KNOWN_SIZE_MISMATCHES.items():
        if pantry_id not in accounted_ids:
            mismatches.append(
                f"pantryitem {pantry_id} no longer disagrees with product {product_id} as "
                f"recorded ({size} {unit})"
            )
    return mismatches


def _dropped_value_losses(connection: sqlite3.Connection) -> list[str]:
    """Rows whose store, brand or ingredient link would be lost by dropping the columns.

    The Product governs brand and ingredient after the rebuild, so a row's value is lost
    unless its Product holds the same one (compared NULL-safely); store has no Product
    counterpart, so any stored value is lost.
    """
    losses = []
    rows = connection.execute(
        "SELECT p.id, p.product_id, p.store, p.brand, pr.brand, p.ingredient_id, "
        "pr.ingredient_id FROM pantryitem p JOIN product pr ON pr.id = p.product_id ORDER BY p.id"
    )
    for (
        pantry_id, product_id, store, brand, product_brand, ingredient_id, product_ingredient_id
    ) in rows:
        if store is not None:
            losses.append(f"pantryitem {pantry_id} would lose store {store!r}")
        if brand != product_brand:
            losses.append(
                f"pantryitem {pantry_id} would lose brand {brand!r} "
                f"(product {product_id} has {product_brand!r})"
            )
        if ingredient_id != product_ingredient_id and KNOWN_INGREDIENT_CHANGES.get(
            pantry_id
        ) != (ingredient_id, product_ingredient_id):
            losses.append(
                f"pantryitem {pantry_id} would lose ingredient_id {ingredient_id} "
                f"(product {product_id} has {product_ingredient_id})"
            )
    return losses


def rebuild_pantryitem_table(db_path: str) -> bool:
    """Fix the recorded rows, then rebuild pantryitem into its F7 shape.

    Returns True if it rebuilt, False if already done. Before any write it exits (SystemExit,
    via ``assert_recent_backup``) unless a fresh ``<db_path>.bak`` exists; the no-op and the
    read-only refusals need no backup.
    """
    state = pantryitem_rebuild_state(db_path)
    if state == "rebuilt":
        print("pantryitem: already rebuilt, nothing to do")
        return False
    if state == "partial":
        raise RuntimeError(
            "pantryitem is in a partial state (some dropped columns remain); restore M4I.db.bak"
        )
    if product_rebuild_state(db_path) != "rebuilt":
        raise RuntimeError(
            "product is not in its F18 shape; run scripts.rebuild_product_table first"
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

        connection.execute("BEGIN IMMEDIATE")
        old_pantry_count = connection.execute("SELECT count(*) FROM pantryitem").fetchone()[0]
        old_product_count = connection.execute("SELECT count(*) FROM product").fetchone()[0]
        # Refuse anything the frozen DDL would silently drop: an extra column, index or trigger.
        actual_columns = {row[1] for row in connection.execute("PRAGMA table_info(pantryitem)")}
        if actual_columns != set(LEGACY_COLUMNS):
            raise RuntimeError(
                f"pantryitem columns {sorted(actual_columns)} differ from the expected "
                f"{sorted(LEGACY_COLUMNS)}; rolled back"
            )
        pantry_objects_sql = [
            row[0]
            for row in connection.execute(
                "SELECT sql FROM sqlite_master WHERE type IN ('index', 'trigger') "
                "AND tbl_name = 'pantryitem'"
            )
        ]
        if pantry_objects_sql:
            raise RuntimeError(
                f"pantryitem has unexpected indexes or triggers {pantry_objects_sql}; rolled back"
            )

        failures = _fix_precondition_failures(connection)
        if failures:
            raise RuntimeError(f"data fix preconditions failed: {failures}; rolled back")
        created = _apply_data_fixes(connection)

        orphan_ids = [
            row[0]
            for row in connection.execute(
                "SELECT id FROM pantryitem WHERE product_id IS NULL ORDER BY id"
            )
        ]
        if orphan_ids:
            raise RuntimeError(f"pantryitem rows without a product: {orphan_ids}; rolled back")
        losses = _dropped_value_losses(connection)
        if losses:
            raise RuntimeError(f"dropped-column check failed: {losses}; rolled back")
        mismatches = _size_mismatches(connection)
        if mismatches:
            raise RuntimeError(f"size/unit check failed: {mismatches}; rolled back")

        quoted_columns = ", ".join(f'"{column}"' for column in COPIED_COLUMNS)
        connection.execute(PANTRYITEM_NEW_DDL)
        connection.execute(
            f"INSERT INTO pantryitem_new ({quoted_columns}) SELECT {quoted_columns} FROM pantryitem"
        )
        connection.execute("DROP TABLE pantryitem")
        connection.execute("ALTER TABLE pantryitem_new RENAME TO pantryitem")

        violations = connection.execute("PRAGMA foreign_key_check").fetchall()
        if violations:
            raise RuntimeError(f"foreign_key_check failed after rebuild: {violations}; rolled back")
        new_count = connection.execute("SELECT count(*) FROM pantryitem").fetchone()[0]
        if new_count != old_pantry_count:
            raise RuntimeError(
                f"pantryitem row count changed {old_pantry_count} -> {new_count}; rolled back"
            )
        new_product_count = connection.execute("SELECT count(*) FROM product").fetchone()[0]
        if new_product_count != old_product_count + created:
            raise RuntimeError(
                f"product row count changed {old_product_count} -> {new_product_count}, "
                f"expected +{created}; rolled back"
            )

        connection.execute("COMMIT")
        print(f"pantryitem: rebuilt ({new_count} rows copied, {created} products created)")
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
    """Check DB present; rebuild_pantryitem_table owns the state checks and backup gate."""
    if not os.path.exists("M4I.db"):
        sys.exit(
            "M4I.db not found in the current directory. Run from backend/ as "
            ".venv/bin/python -m scripts.rebuild_pantryitem_table."
        )
    # A no-op writes nothing, so it needs no fresh backup.
    if pantryitem_rebuild_state("M4I.db") == "rebuilt":
        print("pantryitem: already rebuilt, nothing to do")
        return
    rebuild_pantryitem_table("M4I.db")


if __name__ == "__main__":
    main()
