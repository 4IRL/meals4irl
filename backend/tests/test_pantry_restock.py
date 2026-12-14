from datetime import date

import pytest

from services.pantry_restock import (
    RestockPlan,
    RestockRecord,
    ReversalPlan,
    StockRowState,
    plan_restock,
    plan_reversal,
)

TODAY = date(2026, 12, 13)
OLD = date(2026, 11, 1)
OLDER = date(2026, 10, 1)


def _row(row_id: int, qty: float, listed: bool, last_stocked: date, room_id: int | None = None) -> StockRowState:
    return StockRowState(id=row_id, qty=qty, listed=listed, lastStocked=last_stocked, room_id=room_id)


class TestPlanRestock:
    def test_no_rows_creates_a_roomless_row(self) -> None:
        assert plan_restock([], 3, TODAY) == RestockPlan(
            kind="create",
            pantry_item_id=None,
            qty=3,
            listed=True,
            lastStocked=TODAY,
            room_id=None,
            created=True,
            priorQty=None,
            priorListed=None,
            priorLastStocked=None,
        )

    def test_one_listed_row_gains_the_qty(self) -> None:
        plan = plan_restock([_row(7, 2, True, OLD, room_id=4)], 3, TODAY)
        assert plan == RestockPlan(
            kind="update",
            pantry_item_id=7,
            qty=5,
            listed=True,
            lastStocked=TODAY,
            room_id=4,
            created=False,
            priorQty=2,
            priorListed=True,
            priorLastStocked=OLD,
        )

    def test_archived_most_recent_row_is_overwritten_and_restored(self) -> None:
        plan = plan_restock([_row(7, 0.5, False, OLD, room_id=4)], 2, TODAY)
        assert plan.kind == "update"
        assert plan.room_id == 4
        assert plan.pantry_item_id == 7
        assert plan.qty == 2
        assert plan.listed is True
        assert plan.lastStocked == TODAY
        assert (plan.priorQty, plan.priorListed, plan.priorLastStocked) == (0.5, False, OLD)
        assert plan.created is False

    def test_latest_last_stocked_wins_even_when_archived(self) -> None:
        rows = [_row(1, 4, True, OLDER), _row(2, 1, False, OLD)]
        plan = plan_restock(rows, 1, TODAY)
        assert plan.pantry_item_id == 2
        assert plan.qty == 1
        assert plan.listed is True

    def test_listed_row_wins_when_it_is_newer(self) -> None:
        rows = [_row(1, 4, True, OLD), _row(2, 1, False, OLDER)]
        plan = plan_restock(rows, 1, TODAY)
        assert plan.pantry_item_id == 1
        assert plan.qty == 5

    def test_equal_dates_break_ties_by_highest_id(self) -> None:
        rows = [_row(9, 1, True, OLD), _row(3, 1, True, OLD)]
        assert plan_restock(rows, 1, TODAY).pantry_item_id == 9


class TestPlanReversal:
    def test_created_record_archives_the_row(self) -> None:
        record = RestockRecord(qtyAdded=2, created=True, priorQty=None, priorListed=None, priorLastStocked=None)
        current = _row(7, 2, True, OLD)
        assert plan_reversal(record, current) == ReversalPlan(qty=0, listed=False, lastStocked=OLD)

    def test_prior_listed_subtracts_the_added_qty(self) -> None:
        record = RestockRecord(qtyAdded=2, created=False, priorQty=3, priorListed=True, priorLastStocked=OLD)
        current = _row(7, 5, True, TODAY)
        assert plan_reversal(record, current) == ReversalPlan(qty=3, listed=True, lastStocked=OLD)

    def test_prior_listed_clamps_at_zero(self) -> None:
        record = RestockRecord(qtyAdded=2, created=False, priorQty=3, priorListed=True, priorLastStocked=OLD)
        current = _row(7, 1, True, TODAY)
        assert plan_reversal(record, current) == ReversalPlan(qty=0, listed=True, lastStocked=OLD)

    def test_prior_archived_restores_the_prior_qty(self) -> None:
        record = RestockRecord(qtyAdded=2, created=False, priorQty=0.5, priorListed=False, priorLastStocked=OLD)
        current = _row(7, 2, True, TODAY)
        assert plan_reversal(record, current) == ReversalPlan(qty=0.5, listed=False, lastStocked=OLD)

    @pytest.mark.parametrize(
        "record",
        [
            RestockRecord(qtyAdded=2, created=False, priorQty=3, priorListed=None, priorLastStocked=OLD),
            RestockRecord(qtyAdded=2, created=False, priorQty=3, priorListed=True, priorLastStocked=None),
            RestockRecord(qtyAdded=2, created=False, priorQty=None, priorListed=False, priorLastStocked=OLD),
            RestockRecord(qtyAdded=2, created=True, priorQty=3, priorListed=True, priorLastStocked=OLD),
        ],
    )
    def test_inconsistent_record_raises(self, record: RestockRecord) -> None:
        with pytest.raises(ValueError):
            plan_reversal(record, _row(7, 2, True, TODAY))
