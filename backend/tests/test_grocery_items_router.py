from datetime import date

import pytest
from httpx import Response
from sqlalchemy import event
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm.attributes import set_committed_value
from sqlmodel import Session, select

from enums import grocerySourceEnum
from models.grocery_list_item import GroceryListItem
from models.pantry import PantryItem
from models.pantry_restock import PantryRestock
from models.room import Room
from models.store import Store

# A pantry row's lastStocked before the check-offs under test.
STOCKED = date(2026, 11, 1)


def _seed_ingredient(client, name: str = "lemons") -> Response:
    response = client.post("/ingredient", json={"name": name})
    assert response.status_code == 200
    return response


def _seed_product(client, name: str = "Ragu", store_id: int | None = None, storeOrder: float | None = None) -> Response:
    response = client.post(
        "/product",
        json={
            "name": name,
            "containerSize": 24,
            "containerUnit": "ozm",
            "store_id": store_id,
            "storeOrder": storeOrder,
        },
    )
    assert response.status_code == 200
    return response


def _seed_store(session: Session) -> int:
    # For brevity the store is seeded through the shared session that the
    # `client` fixture also uses.
    store = Store(name="Costco", color="#2e7d32")
    session.add(store)
    session.commit()
    session.refresh(store)
    assert store.id is not None
    return store.id


def _seed_generated_line(session: Session, **fields: object) -> int:
    line = GroceryListItem(source=grocerySourceEnum.GENERATED, **fields)
    session.add(line)
    session.commit()
    session.refresh(line)
    assert line.id is not None
    return line.id


def _seed_pantry(
    session: Session,
    product_id: int,
    qty: float,
    lastStocked: date,
    listed: bool = True,
    room_id: int | None = None,
) -> int:
    item = PantryItem(product_id=product_id, qty=qty, lastStocked=lastStocked, listed=listed, room_id=room_id)
    session.add(item)
    session.commit()
    session.refresh(item)
    assert item.id is not None
    return item.id


def _seed_room(session: Session) -> int:
    room = Room(name="Pantry")
    session.add(room)
    session.commit()
    session.refresh(room)
    assert room.id is not None
    return room.id


def _pantry_rows(session: Session, product_id: int) -> list[PantryItem]:
    # The router committed through the same session; expire so reads see the database.
    session.expire_all()
    return list(
        session.exec(select(PantryItem).where(PantryItem.product_id == product_id).order_by(PantryItem.id)).all()
    )


def _restock_records(session: Session) -> list[PantryRestock]:
    session.expire_all()
    return list(session.exec(select(PantryRestock)).all())


@pytest.fixture
def today(monkeypatch: pytest.MonkeyPatch) -> date:
    fixed_today = date(2026, 12, 13)
    monkeypatch.setattr("routers.grocery_items._today", lambda: fixed_today)
    return fixed_today


def test_get_grocery_items_url_is_plural(client):
    response = client.get("/grocery_items/")
    assert response.status_code == 200
    assert response.json() == []


def test_post_grocery_item_product_line_returns_line_with_embedded_product(client, session: Session):
    store_id = _seed_store(session)
    _seed_product(client, store_id=store_id, storeOrder=2.5)
    response = client.post("/grocery_item", json={"product_id": 1, "qty": 2})
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == 1
    assert body["qty"] == 2
    assert body["unit"] is None
    assert body["checked"] is False
    assert body["source"] == "manual"
    assert body["ingredient"] is None
    assert body["product"]["store_id"] == 1
    assert body["product"]["storeOrder"] == 2.5


def test_post_grocery_item_ingredient_line_returns_embedded_ingredient(client):
    _seed_ingredient(client)
    response = client.post("/grocery_item", json={"ingredient_id": 1, "qty": 3, "unit": "ea"})
    assert response.status_code == 200
    body = response.json()
    assert body["unit"] == "ea"
    assert body["ingredient"]["name"] == "lemons"
    assert body["product"] is None


def test_post_grocery_item_existing_line_updates_it_instead_of_duplicating(client, session: Session):
    _seed_ingredient(client)
    line_id = _seed_generated_line(session, ingredient_id=1, qty=500, unit="g")
    response = client.post("/grocery_item", json={"ingredient_id": 1, "qty": 2, "unit": "cup"})
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == line_id
    assert body["qty"] == 2
    assert body["unit"] == "cup"
    assert body["source"] == "manual"
    assert len(client.get("/grocery_items/").json()) == 1


def test_post_grocery_item_re_adding_checked_line_unchecks_and_sets_qty(client):
    _seed_product(client)
    line_id = client.post("/grocery_item", json={"product_id": 1, "qty": 2}).json()["id"]
    assert client.put(f"/grocery_item/{line_id}", json={"checked": True}).status_code == 200
    response = client.post("/grocery_item", json={"product_id": 1, "qty": 1})
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == line_id
    assert body["checked"] is False
    assert body["qty"] == 1
    assert body["source"] == "manual"


def test_post_grocery_item_upsert_onto_generated_product_line_makes_it_manual(client, session: Session):
    _seed_product(client)
    line_id = _seed_generated_line(session, product_id=1, qty=1)
    response = client.post("/grocery_item", json={"product_id": 1, "qty": 3})
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == line_id
    assert body["qty"] == 3
    assert body["source"] == "manual"


class _LookupMissResult:
    """Wraps an exec() result so `.first()` finds no row, as a racing request would see."""

    def __init__(self, result: object) -> None:
        self._result = result

    def first(self) -> None:
        return None

    def __getattr__(self, name: str) -> object:
        return getattr(self._result, name)


def test_post_grocery_item_unique_race_returns_retry_hint_409(client, session: Session, monkeypatch):
    _seed_ingredient(client)
    _seed_generated_line(session, ingredient_id=1, qty=1, unit="g")
    original_exec = session.exec
    exec_calls = 0

    def exec_missing_first_lookup(*args: object, **kwargs: object) -> object:
        nonlocal exec_calls
        exec_calls += 1
        result = original_exec(*args, **kwargs)
        return _LookupMissResult(result) if exec_calls == 1 else result

    monkeypatch.setattr(session, "exec", exec_missing_first_lookup)
    response = client.post("/grocery_item", json={"ingredient_id": 1, "qty": 2, "unit": "g"})
    assert response.status_code == 409
    assert response.json() == {
        "detail": "A grocery line for this product or ingredient already exists; retry to update it."
    }


def test_post_grocery_item_orphan_product_returns_409(client):
    response = client.post("/grocery_item", json={"product_id": 999, "qty": 1})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced product or ingredient does not exist."}


def test_post_grocery_item_orphan_ingredient_returns_409(client):
    response = client.post("/grocery_item", json={"ingredient_id": 999, "qty": 1, "unit": "g"})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced product or ingredient does not exist."}


@pytest.mark.parametrize(
    "payload",
    [
        {"qty": 1},
        {"product_id": 1, "ingredient_id": 1, "qty": 1},
        {"product_id": 1, "qty": 1, "unit": "g"},
        {"ingredient_id": 1, "qty": 1},
        {"ingredient_id": 1, "qty": 1, "unit": "jar"},
        {"product_id": 1, "qty": 0},
        {"product_id": 1, "qty": -1},
    ],
)
def test_post_grocery_item_invalid_body_returns_422(client, payload):
    _seed_ingredient(client)
    _seed_product(client)
    response = client.post("/grocery_item", json=payload)
    assert response.status_code == 422
    assert client.get("/grocery_items/?include_checked=true").json() == []


@pytest.mark.parametrize("non_finite", ["Infinity", "-Infinity", "NaN"])
def test_post_grocery_item_non_finite_qty_returns_422(client, non_finite):
    _seed_product(client)
    response = client.post(
        "/grocery_item",
        content=f'{{"product_id": 1, "qty": {non_finite}}}',
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert isinstance(detail, list) and detail
    assert detail[0]["loc"] == ["body", "qty"]


@pytest.mark.parametrize("payload", [{"qty": 0}, {"qty": -1}, {"unit": "jar"}])
def test_put_grocery_item_invalid_body_returns_422(client, payload):
    _seed_ingredient(client)
    created = client.post("/grocery_item", json={"ingredient_id": 1, "qty": 3, "unit": "ea"}).json()
    response = client.put(f"/grocery_item/{created['id']}", json=payload)
    assert response.status_code == 422
    assert client.get("/grocery_items/").json() == [created]


@pytest.mark.parametrize("non_finite", ["Infinity", "-Infinity", "NaN"])
def test_put_grocery_item_non_finite_qty_returns_422(client, non_finite):
    _seed_product(client)
    created = client.post("/grocery_item", json={"product_id": 1, "qty": 2}).json()
    response = client.put(
        f"/grocery_item/{created['id']}",
        content=f'{{"qty": {non_finite}}}',
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert isinstance(detail, list) and detail
    assert detail[0]["loc"] == ["body", "qty"]
    assert client.get("/grocery_items/").json() == [created]


def test_post_grocery_item_ignores_client_source_and_checked(client):
    _seed_product(client)
    response = client.post(
        "/grocery_item",
        json={"product_id": 1, "qty": 1, "source": "generated", "checked": True},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["source"] == "manual"
    assert body["checked"] is False


def _seed_checked_and_unchecked_lines(client) -> None:
    _seed_product(client, name="Ragu")
    _seed_product(client, name="Barilla")
    _seed_product(client, name="Rao's")
    for product_id in (1, 2, 3):
        assert client.post("/grocery_item", json={"product_id": product_id, "qty": 1}).status_code == 200
    assert client.put("/grocery_item/2", json={"checked": True}).status_code == 200


def test_get_grocery_items_hides_checked_by_default(client):
    _seed_checked_and_unchecked_lines(client)
    response = client.get("/grocery_items/")
    assert response.status_code == 200
    assert [line["id"] for line in response.json()] == [1, 3]


def test_get_grocery_items_include_checked_returns_all(client):
    _seed_checked_and_unchecked_lines(client)
    response = client.get("/grocery_items/?include_checked=true")
    assert response.status_code == 200
    assert [line["id"] for line in response.json()] == [1, 2, 3]
    assert [line["checked"] for line in response.json()] == [False, True, False]


def test_get_grocery_items_loads_relations_without_n_plus_one(client, session: Session):
    for index in range(3):
        _seed_product(client, name=f"Product {index}")
        assert client.post("/grocery_item", json={"product_id": index + 1, "qty": 1}).status_code == 200
    for index in range(2):
        _seed_ingredient(client, name=f"Ingredient {index}")
        assert (
            client.post("/grocery_item", json={"ingredient_id": index + 1, "qty": 1, "unit": "g"}).status_code
            == 200
        )
    # Empty the identity map so a lazy load would have to hit the database.
    session.expunge_all()

    executed_statements: list[str] = []

    def record_statement(_conn: object, _cursor: object, statement: str, *_rest: object) -> None:
        executed_statements.append(statement)

    engine = session.get_bind()
    event.listen(engine, "before_cursor_execute", record_statement)
    try:
        response = client.get("/grocery_items/")
    finally:
        event.remove(engine, "before_cursor_execute", record_statement)

    assert response.status_code == 200
    assert len(response.json()) == 5
    # One SELECT for the lines plus one selectinload SELECT per relation (no N+1).
    selects = [statement for statement in executed_statements if statement.lstrip().upper().startswith("SELECT")]
    assert len(selects) <= 3


def test_put_grocery_item_qty_makes_generated_line_manual(client, session: Session):
    _seed_product(client)
    line_id = _seed_generated_line(session, product_id=1, qty=2)
    response = client.put(f"/grocery_item/{line_id}", json={"qty": 4})
    assert response.status_code == 200
    assert response.json()["qty"] == 4
    assert response.json()["source"] == "manual"


def test_put_grocery_item_unit_makes_generated_line_manual(client, session: Session):
    _seed_ingredient(client)
    line_id = _seed_generated_line(session, ingredient_id=1, qty=500, unit="g")
    response = client.put(f"/grocery_item/{line_id}", json={"unit": "tbsp"})
    assert response.status_code == 200
    assert response.json()["unit"] == "tbsp"
    assert response.json()["source"] == "manual"


def test_put_grocery_item_checked_only_keeps_source(client, session: Session):
    _seed_product(client)
    line_id = _seed_generated_line(session, product_id=1, qty=2)
    checked_response = client.put(f"/grocery_item/{line_id}", json={"checked": True})
    assert checked_response.status_code == 200
    assert checked_response.json()["checked"] is True
    assert checked_response.json()["source"] == "generated"
    unchecked_response = client.put(f"/grocery_item/{line_id}", json={"checked": False})
    assert unchecked_response.status_code == 200
    assert unchecked_response.json()["checked"] is False
    assert unchecked_response.json()["source"] == "generated"


def test_put_grocery_item_empty_body_leaves_generated_line_unchanged(client, session: Session):
    _seed_ingredient(client)
    line_id = _seed_generated_line(session, ingredient_id=1, qty=500, unit="g")
    response = client.put(f"/grocery_item/{line_id}", json={})
    assert response.status_code == 200
    body = response.json()
    assert body["qty"] == 500
    assert body["unit"] == "g"
    assert body["checked"] is False
    assert body["source"] == "generated"


def test_put_grocery_item_qty_and_unit_together_makes_generated_ingredient_line_manual(client, session: Session):
    _seed_ingredient(client)
    line_id = _seed_generated_line(session, ingredient_id=1, qty=500, unit="g")
    response = client.put(f"/grocery_item/{line_id}", json={"qty": 2, "unit": "cup"})
    assert response.status_code == 200
    body = response.json()
    assert body["qty"] == 2
    assert body["unit"] == "cup"
    assert body["source"] == "manual"


def test_put_grocery_item_unit_on_product_line_returns_422(client):
    _seed_product(client)
    created = client.post("/grocery_item", json={"product_id": 1, "qty": 2}).json()
    response = client.put(f"/grocery_item/{created['id']}", json={"unit": "g"})
    assert response.status_code == 422
    assert response.json() == {"detail": "Product lines have no unit."}
    assert client.get("/grocery_items/").json() == [created]


def test_put_grocery_item_explicit_null_qty_returns_422(client):
    _seed_product(client)
    client.post("/grocery_item", json={"product_id": 1, "qty": 2})
    response = client.put("/grocery_item/1", json={"qty": None})
    assert response.status_code == 422
    assert "qty cannot be null" in response.text


def test_put_grocery_item_explicit_null_unit_returns_422(client):
    _seed_ingredient(client)
    client.post("/grocery_item", json={"ingredient_id": 1, "qty": 3, "unit": "ea"})
    response = client.put("/grocery_item/1", json={"unit": None})
    assert response.status_code == 422
    assert "unit cannot be null" in response.text


def test_put_grocery_item_restock_fields_on_ingredient_line_return_200(client):
    _seed_ingredient(client, "flour")
    _seed_product(client)
    line = client.post("/grocery_item", json={"ingredient_id": 1, "qty": 2, "unit": "ea"}).json()
    response = client.put(
        f"/grocery_item/{line['id']}", json={"checked": True, "restock_product_id": 1, "restockQty": 1}
    )
    assert response.status_code == 200
    assert response.json()["checked"] is True


def _product_line(client, qty: float = 2) -> dict:
    """Seed Product 1 and an unchecked line for it."""
    _seed_product(client)
    response = client.post("/grocery_item", json={"product_id": 1, "qty": qty})
    assert response.status_code == 200
    return response.json()


def _ingredient_line_and_product(client) -> dict:
    """Seed ingredient 1, Product 1 and an unchecked ingredient line."""
    _seed_ingredient(client, "flour")
    _seed_product(client)
    response = client.post("/grocery_item", json={"ingredient_id": 1, "qty": 2, "unit": "ea"})
    assert response.status_code == 200
    return response.json()


def _put(client, line_id: int, body: dict) -> Response:
    response = client.put(f"/grocery_item/{line_id}", json=body)
    assert response.status_code == 200, response.text
    return response


def test_put_grocery_item_check_off_never_stocked_product_creates_row(client, session: Session, today: date):
    line = _product_line(client, qty=2)
    assert _put(client, line["id"], {"checked": True}).json()["checked"] is True
    rows = _pantry_rows(session, 1)
    assert len(rows) == 1
    assert rows[0].qty == 2
    assert rows[0].listed is True
    assert rows[0].room_id is None
    assert rows[0].lastStocked == today


def test_put_grocery_item_check_off_stocked_product_adds_in_place(client, session: Session, today: date):
    line = _product_line(client, qty=2)
    room_id = _seed_room(session)
    pantry_id = _seed_pantry(session, 1, 1, STOCKED, room_id=room_id)
    _put(client, line["id"], {"checked": True})
    rows = _pantry_rows(session, 1)
    assert [row.id for row in rows] == [pantry_id]
    assert rows[0].qty == 3
    assert rows[0].room_id == room_id
    assert rows[0].lastStocked == today
    assert rows[0].listed is True


def test_put_grocery_item_check_off_restores_archived_row(client, session: Session, today: date):
    line = _product_line(client, qty=2)
    pantry_id = _seed_pantry(session, 1, 0.5, STOCKED, listed=False)
    _put(client, line["id"], {"checked": True})
    rows = _pantry_rows(session, 1)
    assert [row.id for row in rows] == [pantry_id]
    assert rows[0].qty == 2
    assert rows[0].listed is True
    assert rows[0].lastStocked == today


def test_put_grocery_item_check_off_changes_only_most_recent_row(client, session: Session, today: date):
    line = _product_line(client, qty=2)
    newer = date(2026, 11, 15)
    _seed_pantry(session, 1, 1, STOCKED)
    _seed_pantry(session, 1, 4, newer)
    target_id = _seed_pantry(session, 1, 1, newer)  # same date, higher id: the tiebreak winner
    _put(client, line["id"], {"checked": True})
    rows = _pantry_rows(session, 1)
    assert [(row.qty, row.lastStocked) for row in rows] == [(1, STOCKED), (4, newer), (3, today)]
    assert rows[2].id == target_id


def test_put_grocery_item_check_off_uses_post_update_qty(client, session: Session, today: date):
    line = _product_line(client, qty=2)
    _put(client, line["id"], {"qty": 3, "checked": True})
    rows = _pantry_rows(session, 1)
    assert [row.qty for row in rows] == [3]


def test_put_grocery_item_check_off_repeated_leaves_pantry_unchanged(client, session: Session, today: date):
    line = _product_line(client, qty=2)
    _put(client, line["id"], {"checked": True})
    _put(client, line["id"], {"checked": True})
    rows = _pantry_rows(session, 1)
    assert [row.qty for row in rows] == [2]
    assert len(_restock_records(session)) == 1


def test_put_grocery_item_check_off_race_restocks_once(client, session: Session, today: date):
    # Two devices check the same line off: the second request read
    # checked=False before the first committed. Simulate that by checking the
    # line off for real, then making the identity-mapped instance (which the
    # router's session.get returns) believe it is still unchecked.
    line = _product_line(client, qty=2)
    _put(client, line["id"], {"checked": True})
    first_record = _restock_records(session)[0]
    first_record_id, first_pantry_id = first_record.id, first_record.pantry_item_id
    stale = session.get(GroceryListItem, line["id"])
    assert stale is not None and stale.checked is True
    set_committed_value(stale, "checked", False)

    response = _put(client, line["id"], {"checked": True})

    assert response.json()["checked"] is True
    assert [row.qty for row in _pantry_rows(session, 1)] == [2]
    records = _restock_records(session)
    assert [(record.id, record.pantry_item_id) for record in records] == [(first_record_id, first_pantry_id)]


def test_put_grocery_item_check_off_race_still_applies_other_fields(client, session: Session, today: date):
    line = _product_line(client, qty=2)
    _put(client, line["id"], {"checked": True})
    stale = session.get(GroceryListItem, line["id"])
    assert stale is not None
    set_committed_value(stale, "checked", False)

    response = _put(client, line["id"], {"checked": True, "qty": 5})

    assert response.json()["qty"] == 5
    assert response.json()["checked"] is True
    assert [row.qty for row in _pantry_rows(session, 1)] == [2]
    assert len(_restock_records(session)) == 1


def test_put_grocery_item_check_off_ingredient_line_alone_writes_no_pantry(client, session: Session, today: date):
    line = _ingredient_line_and_product(client)
    assert _put(client, line["id"], {"checked": True}).json()["checked"] is True
    session.expire_all()
    assert session.exec(select(PantryItem)).all() == []
    assert _restock_records(session) == []


def test_put_grocery_item_check_off_ingredient_line_stocks_chosen_product(client, session: Session, today: date):
    line = _ingredient_line_and_product(client)
    _seed_pantry(session, 1, 1, STOCKED)
    _put(client, line["id"], {"checked": True, "restock_product_id": 1, "restockQty": 2})
    rows = _pantry_rows(session, 1)
    assert [(row.qty, row.lastStocked) for row in rows] == [(3, today)]


def test_put_grocery_item_check_off_restock_fields_on_product_line_returns_422(
    client, session: Session, today: date
):
    line = _product_line(client, qty=2)
    response = client.put(
        f"/grocery_item/{line['id']}", json={"checked": True, "restock_product_id": 1, "restockQty": 1}
    )
    assert response.status_code == 422
    assert response.json() == {"detail": "Product lines restock their own Product."}
    assert client.get("/grocery_items/").json() == [line]
    assert _pantry_rows(session, 1) == []


def test_put_grocery_item_check_off_restock_fields_on_checked_line_are_ignored(
    client, session: Session, today: date
):
    line = _ingredient_line_and_product(client)
    body = {"checked": True, "restock_product_id": 1, "restockQty": 2}
    _put(client, line["id"], body)
    assert [row.qty for row in _pantry_rows(session, 1)] == [2]
    _put(client, line["id"], body)
    assert [row.qty for row in _pantry_rows(session, 1)] == [2]
    _put(client, line["id"], {"checked": True, "restock_product_id": 999, "restockQty": 2})
    assert [row.qty for row in _pantry_rows(session, 1)] == [2]
    assert len(_restock_records(session)) == 1


def test_put_grocery_item_check_off_unknown_restock_product_returns_409(client, session: Session, today: date):
    line = _ingredient_line_and_product(client)
    response = client.put(
        f"/grocery_item/{line['id']}", json={"checked": True, "restock_product_id": 999, "restockQty": 2}
    )
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced product or ingredient does not exist."}
    assert client.get("/grocery_items/").json() == [line]
    session.expire_all()
    assert session.exec(select(PantryItem)).all() == []
    assert _restock_records(session) == []


def test_put_grocery_item_uncheck_reverses_created_row(client, session: Session, today: date):
    line = _product_line(client, qty=2)
    _put(client, line["id"], {"checked": True})
    rows = _pantry_rows(session, 1)
    assert [(row.qty, row.listed, row.lastStocked) for row in rows] == [(2, True, today)]
    assert len(_restock_records(session)) == 1
    assert _put(client, line["id"], {"checked": False}).json()["checked"] is False
    rows = _pantry_rows(session, 1)
    # Archived, never deleted (invariant 5); lastStocked stays.
    assert [(row.qty, row.listed, row.lastStocked) for row in rows] == [(0, False, today)]
    assert _restock_records(session) == []


def test_put_grocery_item_uncheck_reverses_listed_row(client, session: Session, today: date):
    line = _product_line(client, qty=2)
    room_id = _seed_room(session)
    _seed_pantry(session, 1, 1, STOCKED, room_id=room_id)
    _put(client, line["id"], {"checked": True})
    rows = _pantry_rows(session, 1)
    assert [(row.qty, row.listed, row.lastStocked) for row in rows] == [(3, True, today)]
    assert len(_restock_records(session)) == 1
    _put(client, line["id"], {"checked": False})
    rows = _pantry_rows(session, 1)
    assert [(row.qty, row.listed, row.lastStocked, row.room_id) for row in rows] == [(1, True, STOCKED, room_id)]
    assert _restock_records(session) == []


def test_put_grocery_item_uncheck_reverses_archived_row(client, session: Session, today: date):
    line = _product_line(client, qty=2)
    _seed_pantry(session, 1, 0.5, STOCKED, listed=False)
    _put(client, line["id"], {"checked": True})
    rows = _pantry_rows(session, 1)
    assert [(row.qty, row.listed, row.lastStocked) for row in rows] == [(2, True, today)]
    assert len(_restock_records(session)) == 1
    _put(client, line["id"], {"checked": False})
    rows = _pantry_rows(session, 1)
    assert [(row.qty, row.listed, row.lastStocked) for row in rows] == [(0.5, False, STOCKED)]
    assert _restock_records(session) == []


def test_put_grocery_item_uncheck_without_record_leaves_pantry(client, session: Session, today: date):
    _seed_product(client)
    _seed_pantry(session, 1, 1, STOCKED)
    line_id = _seed_generated_line(session, product_id=1, qty=2, checked=True)
    assert _put(client, line_id, {"checked": False}).json()["checked"] is False
    rows = _pantry_rows(session, 1)
    assert [(row.qty, row.listed, row.lastStocked) for row in rows] == [(1, True, STOCKED)]


def test_put_grocery_item_uncheck_after_manual_readd_leaves_pantry(client, session: Session, today: date):
    line = _product_line(client, qty=2)
    _put(client, line["id"], {"checked": True})
    readded = client.post("/grocery_item", json={"product_id": 1, "qty": 2})
    assert readded.status_code == 200
    assert readded.json()["checked"] is False
    assert [(row.qty, row.listed) for row in _pantry_rows(session, 1)] == [(2, True)]
    _put(client, line["id"], {"checked": False})
    assert [(row.qty, row.listed) for row in _pantry_rows(session, 1)] == [(2, True)]


def test_put_grocery_item_uncheck_after_stale_record_is_dropped(client, session: Session, today: date):
    line = _ingredient_line_and_product(client)
    _put(client, line["id"], {"checked": True, "restock_product_id": 1, "restockQty": 2})
    assert [row.qty for row in _pantry_rows(session, 1)] == [2]
    readded = client.post("/grocery_item", json={"ingredient_id": 1, "qty": 2, "unit": "ea"})
    assert readded.status_code == 200
    assert readded.json()["checked"] is False
    _put(client, line["id"], {"checked": True})  # "Check off only"
    _put(client, line["id"], {"checked": False})
    assert [(row.qty, row.listed) for row in _pantry_rows(session, 1)] == [(2, True)]
    assert _restock_records(session) == []


def test_put_grocery_item_check_off_rolls_back_restock_on_commit_failure(
    client, session: Session, monkeypatch: pytest.MonkeyPatch, today: date
):
    line = _product_line(client, qty=2)
    original_commit = session.commit
    calls = {"count": 0}

    def failing_commit() -> None:
        calls["count"] += 1
        if calls["count"] == 1:
            raise IntegrityError("stmt", {}, Exception("UNIQUE constraint failed"))
        original_commit()

    monkeypatch.setattr(session, "commit", failing_commit)
    response = client.put(f"/grocery_item/{line['id']}", json={"checked": True})
    assert response.status_code == 409
    session.rollback()
    session.expire_all()
    stored = session.get(GroceryListItem, line["id"])
    assert stored is not None
    assert stored.checked is False
    assert session.exec(select(PantryItem)).all() == []
    assert _restock_records(session) == []


def test_put_grocery_item_missing_id_returns_404(client):
    response = client.put("/grocery_item/999", json={"qty": 1})
    assert response.status_code == 404
    assert response.json() == {"detail": "Grocery item not found."}


def test_delete_grocery_item_missing_id_returns_404(client):
    response = client.delete("/grocery_item/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Grocery item not found."}


def test_delete_grocery_item_returns_deleted_line_with_product(client):
    _seed_product(client)
    client.post("/grocery_item", json={"product_id": 1, "qty": 2})
    response = client.delete("/grocery_item/1")
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == 1
    assert body["product"]["name"] == "Ragu"
    assert client.get("/grocery_items/?include_checked=true").json() == []


def test_delete_product_removes_its_grocery_line(client):
    _seed_product(client)
    assert client.post("/grocery_item", json={"product_id": 1, "qty": 2}).status_code == 200
    response = client.delete("/product/1")
    assert response.status_code == 200
    assert client.get("/grocery_items/?include_checked=true").json() == []


def test_delete_ingredient_removes_its_grocery_line(client):
    _seed_ingredient(client)
    assert client.post("/grocery_item", json={"ingredient_id": 1, "qty": 3, "unit": "ea"}).status_code == 200
    response = client.delete("/ingredient/1")
    assert response.status_code == 200
    assert client.get("/grocery_items/?include_checked=true").json() == []


def test_delete_pantry_referenced_product_still_409s_and_keeps_line(client):
    _seed_product(client)
    pantry_response = client.post("/pantry_item", json={"product_id": 1, "qty": 1, "lastStocked": "2026-10-21"})
    assert pantry_response.status_code == 200
    line = client.post("/grocery_item", json={"product_id": 1, "qty": 2}).json()
    response = client.delete("/product/1")
    assert response.status_code == 409
    assert response.json() == {"detail": "Product is referenced by another resource."}
    assert client.get("/grocery_items/?include_checked=true").json() == [line]
