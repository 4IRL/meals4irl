"""Never gives a grocery line the number of one that is gone.

SQLite hands a deleted row's id to the next insert. A phone that still shows the deleted line would
then check off or delete the new one. So new lines count upward from the highest id this process has
read or given, which covers every id a client was shown since the start. The memory is per database and
is lost on a restart; the backend is one process (see `services/spent_saves.py`).
"""

import threading
from weakref import WeakKeyDictionary

from sqlalchemy import Connection, Engine, event, func, select
from sqlalchemy.orm import QueryContext

from models.grocery_list_item import GroceryListItem

_lock = threading.Lock()
_highest: WeakKeyDictionary[Engine, int] = WeakKeyDictionary()


@event.listens_for(GroceryListItem, "load")
def _remember(line: GroceryListItem, context: QueryContext) -> None:
    engine = context.session.get_bind().engine
    with _lock:
        if line.id is not None and line.id > _highest.get(engine, 0):
            _highest[engine] = line.id


@event.listens_for(GroceryListItem, "before_insert")
def _number(_mapper: object, connection: Connection, line: GroceryListItem) -> None:
    if line.id is not None:
        return
    stored = connection.execute(select(func.max(GroceryListItem.id))).scalar() or 0
    with _lock:
        line.id = max(stored, _highest.get(connection.engine, 0)) + 1
        _highest[connection.engine] = line.id
