"""Copy a meals4irl database with SQLite's online backup, and prove the copy is complete.

Used to move the household's database to the server and to take the ``.bak`` the migration
scripts ask for (root README, "Deployment"). The source is opened read-only and may be in use.

    .venv/bin/python -m scripts.copy_database SOURCE DESTINATION [--replace]

The copy is written beside DESTINATION under a temporary name and takes its place only after
``PRAGMA integrity_check`` is ``ok`` and every table has as many rows as in the source. An
existing DESTINATION is never overwritten, except a ``.bak`` file with ``--replace``.
"""
import argparse
import os
import sqlite3
import sys
from contextlib import closing
from urllib.parse import quote


def _open_read_only(path: str) -> sqlite3.Connection:
    return sqlite3.connect(f"file:{quote(os.path.abspath(path))}?mode=ro", uri=True)


def table_counts(connection: sqlite3.Connection) -> dict[str, int]:
    names = [name for (name,) in connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    )]
    return {name: connection.execute(f'SELECT count(*) FROM "{name}"').fetchone()[0] for name in names}


def copy_database(source: str, destination: str, replace: bool = False) -> dict[str, int]:
    """Copy and verify; return the rows per table. Exits, leaving DESTINATION as it was, on any problem."""
    if not os.path.isfile(source):
        sys.exit(f"{source} not found.")
    if replace and not destination.endswith(".bak"):
        sys.exit("--replace is only for .bak files; move an existing database aside by hand.")
    if os.path.exists(destination) and not replace:
        sys.exit(f"{destination} already exists; nothing was changed.")
    partial = f"{destination}.partial"
    if os.path.exists(partial):
        os.remove(partial)
    try:
        with closing(_open_read_only(source)) as original, closing(sqlite3.connect(partial)) as copy:
            original.backup(copy)
            # Inside one read of the source, so its counts belong to a single moment.
            original.execute("BEGIN")
            expected = table_counts(original)
            result = copy.execute("PRAGMA integrity_check").fetchone()[0]
            counts = table_counts(copy)
        if result != "ok":
            sys.exit(f"The copy failed its integrity check: {result}")
        if not counts:
            sys.exit(f"{source} contains no tables.")
        if counts != expected:
            sys.exit("The copy's row counts differ from the source's. Stop the app that uses it, and retry.")
        os.replace(partial, destination)
    except sqlite3.Error as error:
        sys.exit(f"Could not copy {source}: {error}")
    finally:
        if os.path.exists(partial):
            os.remove(partial)
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description="Copy a meals4irl database and verify the copy.")
    parser.add_argument("source")
    parser.add_argument("destination")
    parser.add_argument("--replace", action="store_true", help="overwrite an existing .bak file")
    arguments = parser.parse_args()
    counts = copy_database(arguments.source, arguments.destination, arguments.replace)
    for name, rows in counts.items():
        print(f"{name}: {rows}")
    print(f"integrity_check: ok, {len(counts)} tables, {sum(counts.values())} rows")


if __name__ == "__main__":
    main()
