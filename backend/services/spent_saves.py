"""Ids of recipe saves that may not be applied (any more): received once already, or given up by the client.

A save whose answer was lost can still arrive after the user has seen the recipe, changed it back and
saved again. The next save names it, and it is then refused. A browser may also send a save again by
itself; the second copy is refused too.

Kept in memory only: the app is one process (docker/Dockerfile), and a restart ends the requests still
waiting in it. Read and changed only while holding SQLite's write lock, so in one order for all saves.
"""

from collections import OrderedDict
from collections.abc import Iterable

# Weeks of household saves; a lost one arrives within seconds or not at all.
MAX_SPENT_SAVES = 10_000

_spent: OrderedDict[str, None] = OrderedDict()


def is_spent(save_id: str) -> bool:
    return save_id in _spent


def spend(save_ids: Iterable[str]) -> None:
    for save_id in save_ids:
        _spent[save_id] = None
        _spent.move_to_end(save_id)
    while len(_spent) > MAX_SPENT_SAVES:
        _spent.popitem(last=False)
