"""One-time, idempotent cleanup of planner slots that hold more than one meal for one person.

Until F36, picking a recipe for a filled slot added a second ``mealplan`` row instead of
replacing the first, so a swapped slot holds both recipes and the grocery list buys for both.
This script finds every date + mealOfDay + user with more than one row and:

- keeps the newest row (highest ``id``, the last pick) and deletes the others, when the rows
  are all leftovers or all fresh meals;
- deletes nothing from a group that mixes a leftover with a fresh meal. It only lists the
  group: clear the slot or pick its meal again in the app.

A slot whose users each have one row is never touched, even when their recipes differ.

Operator checklist, from ``backend/``:

  1. List what would be kept and deleted. This opens the database read-only, so it needs no
     backup and changes nothing:

         .venv/bin/python -m scripts.clean_stacked_meal_slots

  2. Stop the backend and back up per README.md's "Backups" section (SQLite online backup to
     ``backend/M4I.db.bak``).
  3. Delete the listed rows:

         .venv/bin/python -m scripts.clean_stacked_meal_slots --delete

     It refuses unless ``M4I.db.bak`` is fresh (``assert_recent_backup``), is a full copy and
     holds every row it is about to delete. The deletes are one transaction: any failure leaves the database
     unchanged.

A second run finds nothing to delete, writes nothing and needs no fresh backup. With
``M4I_DB_PATH`` set, it acts on that file, and on the ``.bak`` beside it, instead.
"""
import argparse
import os
import sqlite3
import sys
from collections.abc import Sequence
from contextlib import closing
from typing import NamedTuple
from urllib.parse import quote

from scripts.copy_database import table_counts
from scripts.migrate_unit_strings import assert_recent_backup, require_target_db

REQUIRED_COLUMNS = {"id", "date", "mealOfDay", "user_id", "recipe_id", "leftover"}


class MealRow(NamedTuple):
    """One ``mealplan`` row; the first six fields are its stored values."""

    id: int
    date: str
    meal_of_day: str
    user_id: int
    recipe_id: int
    leftover: int
    user_name: str | None
    recipe_title: str | None

    def __str__(self) -> str:
        title = self.recipe_title or f"recipe {self.recipe_id}"
        return f"#{self.id} {title}{' (leftover)' if self.leftover else ''}"


class StackedGroup(NamedTuple):
    """The rows of one date + mealOfDay + user, oldest first; always two or more."""

    rows: list[MealRow]

    @property
    def is_mixed(self) -> bool:
        """True when a leftover sits beside a fresh meal: the owner decides."""
        return len({bool(row.leftover) for row in self.rows}) > 1

    @property
    def doomed(self) -> list[MealRow]:
        """The rows the cleanup deletes: all but the newest, or none of a mixed group."""
        return [] if self.is_mixed else self.rows[:-1]

    def __str__(self) -> str:
        first = self.rows[0]
        slot = f"{first.date} {first.meal_of_day}, {first.user_name or f'user {first.user_id}'}"
        if self.is_mixed:
            return f"{slot}: {', '.join(map(str, self.rows))}"
        return f"{slot}: keep {self.rows[-1]}; delete {', '.join(map(str, self.doomed))}"


def read_meal_rows(connection: sqlite3.Connection) -> list[MealRow]:
    """Every planned meal by date, mealOfDay and user, oldest first."""
    columns = {column[1] for column in connection.execute("PRAGMA table_info(mealplan)")}
    if not columns:
        sys.exit("No mealplan table: this is not a meals4irl database.")
    if not REQUIRED_COLUMNS <= columns:
        sys.exit(
            f"mealplan has no {', '.join(sorted(REQUIRED_COLUMNS - columns))} column. "
            "Run scripts.rebuild_recipe_mealplan_tables first."
        )
    query = (
        'SELECT m.id, m.date, m."mealOfDay", m.user_id, m.recipe_id, m.leftover, u.name, r.title '
        'FROM mealplan m LEFT JOIN "user" u ON u.id = m.user_id LEFT JOIN recipe r ON r.id = m.recipe_id '
        'ORDER BY m.date, m."mealOfDay", m.user_id, m.id'
    )
    return [MealRow(*values) for values in connection.execute(query)]


def find_stacked_groups(rows: list[MealRow]) -> list[StackedGroup]:
    """Every date + mealOfDay + user holding more than one row, in date order."""
    grouped: dict[tuple[str, str, int], list[MealRow]] = {}
    for row in rows:
        grouped.setdefault((row.date, row.meal_of_day, row.user_id), []).append(row)
    return [StackedGroup(rows) for rows in grouped.values() if len(rows) > 1]


def find_changing_cells(rows: list[MealRow], doomed: list[MealRow]) -> list[str]:
    """The slots whose planner cell shows another meal once ``doomed`` is gone.

    A cell shows the slot's oldest row, whoever's it is, so whole slots are compared.
    """
    doomed_ids = {row.id for row in doomed}
    slots: dict[str, list[MealRow]] = {}
    for row in sorted(rows):
        slots.setdefault(f"{row.date} {row.meal_of_day}", []).append(row)
    changing = []
    for slot, slot_rows in sorted(slots.items()):
        before = slot_rows[0]
        after = next(row for row in slot_rows if row.id not in doomed_ids)
        if (before.recipe_id, before.leftover) != (after.recipe_id, after.leftover):
            changing.append(slot)
    return changing


def _print_groups(groups: list[StackedGroup], changing_cells: list[str]) -> None:
    clear_cut = [group for group in groups if not group.is_mixed]
    mixed = [group for group in groups if group.is_mixed]
    if clear_cut:
        print("Stacked meals, newest kept:")
        for group in clear_cut:
            print(f"  {group}")
        if changing_cells:
            print(
                "The planner shows a stacked slot's oldest meal, so these cells show another meal "
                f"once the older rows are gone: {', '.join(changing_cells)}"
            )
    if mixed:
        print("Left alone, a leftover beside a fresh meal (clear the slot or pick its meal again in the app):")
        for group in mixed:
            print(f"  {group}")


def _assert_backup_holds(live: sqlite3.Connection, db_path: str, backup_path: str, doomed: list[MealRow]) -> None:
    """Exit unless the backup is another file, whole, and holds every doomed row unchanged."""
    if os.path.samefile(db_path, backup_path):
        sys.exit(f"{backup_path} is the live database itself, not a copy. Nothing was deleted.")
    with closing(_connect_read_only(backup_path)) as backup:
        try:
            if table_counts(backup) != table_counts(live):
                sys.exit(
                    f"{backup_path} is not a full copy: its tables or row counts differ. Re-run the SQLite "
                    "online backup from README.md's \"Backups\" section. Nothing was deleted."
                )
            saved = {
                tuple(values)
                for values in backup.execute(
                    'SELECT id, date, "mealOfDay", user_id, recipe_id, leftover FROM mealplan'
                )
            }
        except sqlite3.Error as error:
            sys.exit(f"{backup_path} has no usable mealplan table ({error}). Nothing was deleted.")
    missing = [row for row in doomed if tuple(row[:6]) not in saved]
    if missing:
        sys.exit(
            f"{backup_path} does not hold {', '.join(map(str, missing))}. Re-run the SQLite online "
            "backup from README.md's \"Backups\" section. Nothing was deleted."
        )


def _connect_read_only(path: str) -> sqlite3.Connection:
    return sqlite3.connect(f"file:{quote(os.path.abspath(path))}?mode=ro", uri=True)


def list_stacked_slots(db_path: str) -> int:
    """Print what a cleanup would keep and delete; returns the rows it would delete."""
    with closing(_connect_read_only(db_path)) as connection:
        rows = read_meal_rows(connection)
    groups = find_stacked_groups(rows)
    doomed = [row for group in groups for row in group.doomed]
    _print_groups(groups, find_changing_cells(rows, doomed))
    if doomed:
        print(f"{len(doomed)} row(s) would be deleted. Nothing was changed: back up, then add --delete.")
    else:
        print("Nothing to delete.")
    return len(doomed)


def delete_stacked_rows(db_path: str) -> int:
    """Delete the older rows of every clear-cut group; returns the number deleted.

    The write lock is taken before the rows are read and the backup is checked, so nothing
    can change the plan between the check and the deletes.
    """
    # isolation_level=None: the transaction is managed by hand, as in the rebuild scripts.
    with closing(sqlite3.connect(db_path, isolation_level=None)) as connection:
        connection.execute("BEGIN IMMEDIATE")
        try:
            rows = read_meal_rows(connection)
            groups = find_stacked_groups(rows)
            doomed = [row for group in groups for row in group.doomed]
            if doomed:
                assert_recent_backup(db_path, f"{db_path}.bak")
                _assert_backup_holds(connection, db_path, f"{db_path}.bak", doomed)
                for row in doomed:
                    connection.execute("DELETE FROM mealplan WHERE id = ?", (row.id,))
                if any(group.doomed for group in find_stacked_groups(read_meal_rows(connection))):
                    raise RuntimeError("stacked rows remain after the deletes; rolled back")
                connection.execute("COMMIT")
        finally:
            if connection.in_transaction:
                connection.execute("ROLLBACK")
    _print_groups(groups, find_changing_cells(rows, doomed))
    print(f"Deleted {len(doomed)} row(s)." if doomed else "Nothing to delete.")
    return len(doomed)


def main(arguments: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        prog="python -m scripts.clean_stacked_meal_slots",
        description="List planner slots that hold more than one meal for one person.",
    )
    parser.add_argument("--delete", action="store_true", help="delete the listed rows (needs a fresh M4I.db.bak)")
    options = parser.parse_args(arguments)
    db_path = require_target_db("Run from backend/ as .venv/bin/python -m scripts.clean_stacked_meal_slots.")
    if options.delete:
        delete_stacked_rows(db_path)
    else:
        list_stacked_slots(db_path)


if __name__ == "__main__":
    main()
