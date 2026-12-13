import pytest
from httpx import Response
from sqlalchemy import event
from sqlmodel import Session

from enums import grocerySourceEnum
from models.grocery_list_item import GroceryListItem
from models.store import Store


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
