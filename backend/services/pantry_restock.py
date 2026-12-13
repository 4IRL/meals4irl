"""Pure restock planner behind check-off in `PUT /grocery_item/{id}` (F14).

Checking off a grocery line adds its container count to one pantry row of the
bought Product; Undo reverses exactly that write. This module decides both
writes. It is pure: it takes plain input models, opens no Session, runs no
queries and imports no models. The router loads the Product's pantry rows (and
the line's `pantryrestock` record on Undo), converts them to these inputs,
applies the resulting plan and commits.

Restock rules: the single row with the greatest `(lastStocked, id)`, listed or
archived, gains the stock. A listed row adds the qty; an archived row is
restored with the bought qty (its old qty counts nowhere). With no rows, a new
room-less row is created. Reversal undoes the restock from the prior values the
record kept.
"""

from datetime import date
from typing import Literal

from pydantic import BaseModel


class StockRowState(BaseModel):
    """The fields of one pantry row that restock and reversal read."""

    id: int
    qty: float
    listed: bool
    lastStocked: date
    room_id: int | None


class RestockRecord(BaseModel):
    """A `pantryrestock` record: what one check-off restock changed.

    The three prior fields are None exactly when `created` is true.
    """

    qtyAdded: float
    created: bool
    priorQty: float | None
    priorListed: bool | None
    priorLastStocked: date | None


class RestockPlan(BaseModel):
    """The pantry write for one check-off, plus the record fields Undo needs.

    `kind="create"` inserts a new row (`pantry_item_id` is None); `"update"`
    overwrites `qty`, `listed` and `lastStocked` on row `pantry_item_id`.
    """

    kind: Literal["create", "update"]
    pantry_item_id: int | None
    qty: float
    listed: bool
    lastStocked: date
    room_id: int | None
    created: bool
    priorQty: float | None
    priorListed: bool | None
    priorLastStocked: date | None


class ReversalPlan(BaseModel):
    """The pantry row values that undo one recorded restock."""

    qty: float
    listed: bool
    lastStocked: date


def plan_restock(rows: list[StockRowState], qty: float, today: date) -> RestockPlan:
    """Plan stocking `qty` containers of a Product whose pantry rows are `rows`."""
    if not rows:
        return RestockPlan(
            kind="create",
            pantry_item_id=None,
            qty=qty,
            listed=True,
            lastStocked=today,
            room_id=None,
            created=True,
            priorQty=None,
            priorListed=None,
            priorLastStocked=None,
        )
    target = max(rows, key=lambda row: (row.lastStocked, row.id))
    new_qty = target.qty + qty if target.listed else qty
    return RestockPlan(
        kind="update",
        pantry_item_id=target.id,
        qty=new_qty,
        listed=True,
        lastStocked=today,
        room_id=target.room_id,
        created=False,
        priorQty=target.qty,
        priorListed=target.listed,
        priorLastStocked=target.lastStocked,
    )


def plan_reversal(record: RestockRecord, current: StockRowState) -> ReversalPlan:
    """Plan undoing `record` on the restocked row, whose state is now `current`.

    The caller pairs the two: `current` must be the pantry row named by the
    record's `pantry_item_id`. A created row is archived (never deleted) and keeps its `lastStocked`. A row
    that was listed loses the added qty (clamped at 0); a row that was archived
    gets its prior qty back and is archived again.
    """
    if record.created:
        if record.priorQty is not None or record.priorListed is not None or record.priorLastStocked is not None:
            raise ValueError("A restock record of a created row has no prior fields.")
        return ReversalPlan(qty=0, listed=False, lastStocked=current.lastStocked)
    if record.priorListed is None or record.priorLastStocked is None:
        raise ValueError("A restock record of an existing row needs priorListed and priorLastStocked.")
    if record.priorListed:
        return ReversalPlan(
            qty=max(0.0, current.qty - record.qtyAdded),
            listed=True,
            lastStocked=record.priorLastStocked,
        )
    if record.priorQty is None:
        raise ValueError("A restock record of an archived row needs priorQty.")
    return ReversalPlan(qty=record.priorQty, listed=False, lastStocked=record.priorLastStocked)
