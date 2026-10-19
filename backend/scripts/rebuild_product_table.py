"""One-time, idempotent table rebuild giving the live ``product`` table its F18 shape.

It creates the ``store`` table (if missing; an existing one must match its frozen columns and
indexes, or the run rolls back) and rebuilds ``product`` with a nullable ``ingredient_id``, a
nullable ``store_id`` (FK ``store.id``) and a nullable float ``storeOrder``, keeping every row
and its id. ``create_all`` cannot do this: it never alters an existing table. This is the
template for later table-rebuild scripts.

Operator checklist:

  1. Back up per README.md's "Backups" section (SQLite online backup to
     ``backend/M4I.db.bak``). This is enforced inside ``rebuild_product_table`` itself, so
     a direct caller gets it too: before its first write it refuses to change the database
     unless ``<db_path>.bak`` exists, is newer than ``db_path`` and opens as a SQLite
     database holding at least one table (``assert_recent_backup``).
  2. Run from ``backend/`` as a module, **before** starting the backend:

         .venv/bin/python -m scripts.rebuild_product_table

     The file form (``python scripts/rebuild_product_table.py``) fails with
     ``ModuleNotFoundError: No module named 'scripts'`` on the ``scripts.`` import.
  3. It is idempotent: a re-run on a rebuilt database prints "already rebuilt" and
     needs no fresh backup, because it writes nothing. A database with no product table
     yet prints "no product table yet; ..." and exits 0, also without a backup.

The whole rebuild runs in one transaction with ``foreign_keys`` OFF (set before ``BEGIN``,
since SQLite ignores the pragma inside a transaction); ``PRAGMA foreign_key_check`` and a row
count check run before ``COMMIT``, and any failure rolls back, leaving the database unchanged.

The old table is never renamed first. With ``legacy_alter_table=0`` (SQLite's default),
``ALTER TABLE product RENAME TO ...`` would rewrite ``pantryitem``'s FK to point at the renamed
table, so the order is: create ``product_new``, copy, ``DROP TABLE product``, then rename
``product_new`` to ``product``. ``pantryitem``'s FK names ``product`` throughout.

The DDL below is hand-written and frozen: a migration must not follow later model edits.
Once this script has run against a live database, the product/store DDL and the
Product/Store model columns are frozen; changing them needs a new rebuild script.
"""
import os
import sqlite3
import sys
from contextlib import closing
from typing import Literal
from urllib.parse import quote

from scripts.migrate_unit_strings import assert_recent_backup

# Exactly the text create_all emits for Store (CreateTable(Store.__table__) on the sqlite
# dialect, 2026-10-18), plus IF NOT EXISTS so a store table made by an early backend start
# is kept.
STORE_DDL = (
    "CREATE TABLE IF NOT EXISTS store (\n\tname VARCHAR NOT NULL, \n\tcolor VARCHAR NOT NULL, "
    "\n\tid INTEGER NOT NULL, \n\tPRIMARY KEY (id), \n\tUNIQUE (name)\n)"
)
PRODUCT_NEW_DDL = (
    "CREATE TABLE product_new (\n\tbarcode VARCHAR, \n\tformat VARCHAR, \n\tname VARCHAR NOT NULL, "
    "\n\tbrand VARCHAR, \n\tdescription VARCHAR, \n\t\"containerSize\" FLOAT NOT NULL, "
    "\n\t\"containerUnit\" VARCHAR(6) NOT NULL, \n\tingredient_id INTEGER, \n\tstore_id INTEGER, "
    "\n\t\"storeOrder\" FLOAT, \n\tid INTEGER NOT NULL, \n\tPRIMARY KEY (id), "
    "\n\tFOREIGN KEY(ingredient_id) REFERENCES ingredient (id), "
    "\n\tFOREIGN KEY(store_id) REFERENCES store (id)\n)"
)
BARCODE_INDEX_DDL = "CREATE UNIQUE INDEX ix_product_barcode ON product (barcode)"
COPIED_COLUMNS = (
    "barcode", "format", "name", "brand", "description",
    "containerSize", "containerUnit", "ingredient_id", "id",
)
NEW_COLUMNS = {"store_id", "storeOrder"}
# What STORE_DDL produces: (name, type, notnull, pk) per column in order (PRAGMA table_info),
# and (name, unique, origin, columns) per index (PRAGMA index_list/index_info), with no
# triggers. A store table that already exists must match both, since IF NOT EXISTS would
# silently keep a different shape.
STORE_COLUMNS: list[tuple[str, str, int, int]] = [
    ("name", "VARCHAR", 1, 0),
    ("color", "VARCHAR", 1, 0),
    ("id", "INTEGER", 1, 1),
]
STORE_INDEXES: list[tuple[str, int, str, tuple[str, ...]]] = [
    ("sqlite_autoindex_store_1", 1, "u", ("name",)),
]


def _product_column_names(db_path: str) -> set[str]:
    """Read (never write) the product table's column names; empty if there is no table.

    Opened read-only through a URI so a missing file is never created.
    """
    with closing(
        sqlite3.connect(f"file:{quote(os.path.abspath(db_path))}?mode=ro", uri=True)
    ) as connection:
        return {row[1] for row in connection.execute("PRAGMA table_info(product)")}


def product_rebuild_state(db_path: str) -> Literal["legacy", "rebuilt", "partial"]:
    """Read (never write) which shape the product table has; raise if there is none."""
    column_names = _product_column_names(db_path)
    if not column_names:
        raise RuntimeError(f"{db_path} has no product table; nothing to rebuild")
    present = column_names & NEW_COLUMNS
    if present == NEW_COLUMNS:
        return "rebuilt"
    if present:
        return "partial"
    return "legacy"


def rebuild_product_table(db_path: str) -> bool:
    """Rebuild product into its F18 shape. Returns True if it rebuilt, False if already done.

    Before any write it exits (SystemExit, via ``assert_recent_backup``) unless a fresh
    ``<db_path>.bak`` exists; the no-op and the read-only refusals need no backup.
    """
    state = product_rebuild_state(db_path)
    if state == "rebuilt":
        print("product: already rebuilt, nothing to do")
        return False
    if state == "partial":
        raise RuntimeError(
            "product is in a partial state (only one of store_id/storeOrder); restore M4I.db.bak"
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
        old_count = connection.execute("SELECT count(*) FROM product").fetchone()[0]
        # Refuse anything the frozen DDL would silently drop: an extra column, index or trigger.
        actual_columns = {row[1] for row in connection.execute("PRAGMA table_info(product)")}
        if actual_columns != set(COPIED_COLUMNS):
            raise RuntimeError(
                f"product columns {sorted(actual_columns)} differ from the expected "
                f"{sorted(COPIED_COLUMNS)}; rolled back"
            )
        product_objects_sql = [
            row[0]
            for row in connection.execute(
                "SELECT sql FROM sqlite_master WHERE type IN ('index', 'trigger') "
                "AND tbl_name = 'product' AND sql IS NOT NULL"
            )
        ]
        if product_objects_sql != [BARCODE_INDEX_DDL]:
            raise RuntimeError(
                f"product has unexpected indexes or triggers {product_objects_sql}; rolled back"
            )
        store_columns = [
            (row[1], row[2], row[3], row[5])
            for row in connection.execute("PRAGMA table_info(store)")
        ]
        if store_columns:
            if store_columns != STORE_COLUMNS:
                raise RuntimeError(
                    f"existing store columns {store_columns} differ from the expected "
                    f"{STORE_COLUMNS}; rolled back"
                )
            store_indexes = [
                (
                    row[1],
                    row[2],
                    row[3],
                    tuple(
                        info[0]
                        for info in connection.execute(
                            "SELECT name FROM pragma_index_info(?) ORDER BY seqno", (row[1],)
                        )
                    ),
                )
                for row in connection.execute("PRAGMA index_list(store)")
            ]
            store_trigger_count = connection.execute(
                "SELECT count(*) FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'store'"
            ).fetchone()[0]
            if store_indexes != STORE_INDEXES or store_trigger_count:
                raise RuntimeError(
                    f"existing store indexes {store_indexes} (and {store_trigger_count} "
                    f"triggers) differ from the expected {STORE_INDEXES}; rolled back"
                )
        quoted_columns = ", ".join(f'"{column}"' for column in COPIED_COLUMNS)
        connection.execute(STORE_DDL)
        connection.execute(PRODUCT_NEW_DDL)
        connection.execute(
            f"INSERT INTO product_new ({quoted_columns}) SELECT {quoted_columns} FROM product"
        )
        connection.execute("DROP TABLE product")
        connection.execute("ALTER TABLE product_new RENAME TO product")
        connection.execute(BARCODE_INDEX_DDL)

        violations = connection.execute("PRAGMA foreign_key_check").fetchall()
        if violations:
            raise RuntimeError(f"foreign_key_check failed after rebuild: {violations}; rolled back")
        new_count = connection.execute("SELECT count(*) FROM product").fetchone()[0]
        if new_count != old_count:
            raise RuntimeError(f"product row count changed {old_count} -> {new_count}; rolled back")

        connection.execute("COMMIT")
        print(f"product: rebuilt ({new_count} rows copied)")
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
    """Check DB present and table present; rebuild_product_table owns the state and backup gate."""
    if not os.path.exists("M4I.db"):
        sys.exit(
            "M4I.db not found in the current directory. Run from backend/ as "
            ".venv/bin/python -m scripts.rebuild_product_table."
        )
    # A database the backend has never started on has no product table; there is nothing to
    # migrate, so this is a clean exit 0, not an error.
    if not _product_column_names("M4I.db"):
        print("no product table yet; create_all will build the F18 shape")
        return
    rebuild_product_table("M4I.db")


if __name__ == "__main__":
    main()
