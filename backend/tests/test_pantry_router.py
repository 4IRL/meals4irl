from sqlalchemy import event
from sqlmodel import Session

from models.store import Store


def _seed_ingredient(client):
    client.post("/ingredient", json={"name": "strawberries"})


def _seed_product(client, barcode="036200002506"):
    client.post(
        "/product",
        json={"barcode": barcode, "name": "Spaghetti Sauce", "containerSize": 24, "containerUnit": "fl oz", "ingredient_id": 1},
    )


def _full_pantry_payload(product_id: int = 1):
    return {
        "qty": 2,
        "lastStocked": "2026-05-01",
        "product_id": product_id,
    }


def _seed_ingredient_and_product(client):
    _seed_ingredient(client)
    _seed_product(client)


INGREDIENT_LESS_BARCODE = "0123456789012"


def _seed_ingredient_less_product(client, session: Session) -> tuple[int, int]:
    store = Store(name="Costco", color="#2e7d32")
    session.add(store)
    session.commit()
    session.refresh(store)
    assert store.id is not None
    response = client.post(
        "/product",
        json={"barcode": INGREDIENT_LESS_BARCODE, "format": "ean_13", "name": "Paper towels", "store_id": store.id},
    )
    assert response.status_code == 200
    return response.json()["id"], store.id


EXPECTED_SEEDED_PRODUCT = {
    "id": 1,
    "barcode": "036200002506",
    "format": None,
    "name": "Spaghetti Sauce",
    "brand": None,
    "description": None,
    "containerSize": 24,
    "containerUnit": "fl oz",
    "ingredient_id": 1,
    "store_id": None,
    "storeOrder": None,
}

REMOVED_TOP_LEVEL_KEYS = ("containerSize", "containerUnit", "brand", "store", "ingredient_id")


def test_get_pantry_items_url_is_plural(client):
    response = client.get("/pantry_items/")
    assert response.status_code == 200


def test_get_pantry_items_empty_returns_empty_list(client):
    response = client.get("/pantry_items/")
    assert response.json() == []


def test_post_pantry_item_creates(client):
    _seed_ingredient_and_product(client)
    response = client.post("/pantry_item", json=_full_pantry_payload())
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == 1
    assert body["qty"] == 2
    assert body["lastStocked"] == "2026-05-01"
    assert body["expiryDate"] is None
    assert body["listed"] is True
    assert body["product_id"] == 1
    assert body["room_id"] is None
    embedded_product = body["product"]
    assert embedded_product["name"] == "Spaghetti Sauce"
    assert embedded_product["brand"] is None
    assert embedded_product["containerSize"] == 24
    assert embedded_product["containerUnit"] == "fl oz"
    assert embedded_product["ingredient_id"] == 1
    for removed_key in REMOVED_TOP_LEVEL_KEYS:
        assert removed_key not in body


def test_post_pantry_item_missing_product_id_returns_422(client):
    _seed_ingredient_and_product(client)
    response = client.post(
        "/pantry_item",
        json={"qty": 2, "lastStocked": "2026-05-01"},
    )
    assert response.status_code == 422


def test_post_pantry_item_ignores_removed_fields(client):
    _seed_ingredient_and_product(client)
    response = client.post(
        "/pantry_item",
        json={**_full_pantry_payload(), "containerSize": 8, "brand": "Driscoll's", "ingredient_id": 1},
    )
    assert response.status_code == 200
    body = response.json()
    for removed_key in REMOVED_TOP_LEVEL_KEYS:
        assert removed_key not in body


def test_post_pantry_item_with_expiry_and_room_round_trips(client):
    _seed_ingredient_and_product(client)
    client.post("/room", json={"name": "Pantry"})
    response = client.post(
        "/pantry_item",
        json={**_full_pantry_payload(), "expiryDate": "2026-05-08", "room_id": 1},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["expiryDate"] == "2026-05-08"
    assert body["room_id"] == 1
    assert body["listed"] is True
    get_body = client.get("/pantry_item/1").json()
    assert get_body["expiryDate"] == "2026-05-08"
    assert get_body["room_id"] == 1


def test_get_pantry_item_by_id_returns_full_shape(client):
    _seed_ingredient_and_product(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.get("/pantry_item/1")
    assert response.status_code == 200
    body = response.json()
    assert body == {
        "id": 1,
        "qty": 2,
        "lastStocked": "2026-05-01",
        "expiryDate": None,
        "listed": True,
        "product_id": 1,
        "room_id": None,
        "product": EXPECTED_SEEDED_PRODUCT,
    }


def test_get_pantry_item_missing_id_returns_404(client):
    response = client.get("/pantry_item/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Pantry item not found."}


def test_get_pantry_items_embeds_product(client):
    _seed_ingredient_and_product(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.get("/pantry_items/")
    assert response.status_code == 200
    items = response.json()
    assert len(items) == 1
    assert items[0]["product"]["name"] == "Spaghetti Sauce"
    assert items[0]["product"] == EXPECTED_SEEDED_PRODUCT


def test_get_pantry_items_loads_products_in_one_query(client, session: Session):
    _seed_ingredient(client)
    product_count = 3
    for index in range(product_count):
        product_response = client.post(
            "/product",
            json={"barcode": f"00000000000{index}", "name": f"Product {index}", "ingredient_id": 1},
        )
        assert product_response.status_code == 200
        item_response = client.post(
            "/pantry_item", json=_full_pantry_payload(product_id=product_response.json()["id"])
        )
        assert item_response.status_code == 200
    # Empty the identity map so a lazy load would have to hit the database.
    session.expunge_all()

    executed_statements: list[str] = []

    def record_statement(_conn: object, _cursor: object, statement: str, *_rest: object) -> None:
        executed_statements.append(statement)

    engine = session.get_bind()
    event.listen(engine, "before_cursor_execute", record_statement)
    try:
        response = client.get("/pantry_items/")
    finally:
        event.remove(engine, "before_cursor_execute", record_statement)

    assert response.status_code == 200
    assert sorted(item["product"]["barcode"] for item in response.json()) == [
        f"00000000000{index}" for index in range(product_count)
    ]
    # One SELECT for the pantry items plus one selectinload SELECT for all
    # their products, however many items there are (no N+1).
    selects = [statement for statement in executed_statements if statement.lstrip().upper().startswith("SELECT")]
    assert len(selects) == 2


def test_put_pantry_item_partial_preserves_unspecified_fields(client):
    _seed_ingredient_and_product(client)
    client.post("/room", json={"name": "Pantry"})
    client.post(
        "/pantry_item",
        json={**_full_pantry_payload(), "expiryDate": "2026-05-08", "room_id": 1},
    )
    response = client.put("/pantry_item/1", json={"qty": 5})
    assert response.status_code == 200
    body = response.json()
    assert body["qty"] == 5
    assert body["lastStocked"] == "2026-05-01"
    assert body["expiryDate"] == "2026-05-08"
    assert body["product_id"] == 1
    assert body["room_id"] == 1


def test_put_pantry_item_explicit_null_clears_optional_fields(client):
    # apply_update's exclude_unset semantics must treat explicit nulls as
    # "set to null", not "unset".
    _seed_ingredient_and_product(client)
    client.post("/room", json={"name": "Pantry"})
    client.post(
        "/pantry_item",
        json={**_full_pantry_payload(), "expiryDate": "2026-05-08", "room_id": 1},
    )
    response = client.put("/pantry_item/1", json={"expiryDate": None, "room_id": None})
    assert response.status_code == 200
    body = response.json()
    assert body["expiryDate"] is None
    assert body["room_id"] is None
    get_body = client.get("/pantry_item/1").json()
    assert get_body["expiryDate"] is None
    assert get_body["room_id"] is None


def test_put_pantry_item_changing_product_id_embeds_new_product(client):
    _seed_ingredient_and_product(client)
    client.post(
        "/product",
        json={"barcode": "0000000000017", "name": "Black Beans", "containerSize": 15, "containerUnit": "ozm"},
    )
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"product_id": 2})
    assert response.status_code == 200
    body = response.json()
    assert body["product_id"] == 2
    assert body["product"]["id"] == 2
    assert body["product"]["name"] == "Black Beans"


def test_put_pantry_item_missing_id_returns_404(client):
    response = client.put("/pantry_item/999", json={"qty": 1})
    assert response.status_code == 404
    assert response.json() == {"detail": "Pantry item not found."}


def test_delete_pantry_item_removes(client):
    _seed_ingredient_and_product(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    delete_response = client.delete("/pantry_item/1")
    assert delete_response.status_code == 200
    assert delete_response.json()["id"] == 1
    get_response = client.get("/pantry_item/1")
    assert get_response.status_code == 404


def test_delete_pantry_item_returns_embedded_product(client):
    _seed_ingredient_and_product(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    delete_response = client.delete("/pantry_item/1")
    assert delete_response.status_code == 200
    assert delete_response.json()["product"]["name"] == "Spaghetti Sauce"


def test_delete_pantry_item_missing_id_returns_404(client):
    response = client.delete("/pantry_item/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Pantry item not found."}


def test_put_pantry_item_explicit_null_lastStocked_returns_422(client):
    _seed_ingredient_and_product(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"lastStocked": None})
    assert response.status_code == 422
    assert "lastStocked cannot be null" in response.text


def test_put_pantry_item_explicit_null_qty_returns_422(client):
    _seed_ingredient_and_product(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"qty": None})
    assert response.status_code == 422
    assert "qty cannot be null" in response.text


def test_put_pantry_item_explicit_null_product_id_returns_422(client):
    _seed_ingredient_and_product(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"product_id": None})
    assert response.status_code == 422
    assert "product_id cannot be null" in response.text


def test_put_pantry_item_explicit_null_listed_returns_422(client):
    _seed_ingredient_and_product(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"listed": None})
    assert response.status_code == 422
    assert "listed cannot be null" in response.text


def test_post_pantry_item_zero_qty_is_valid(client):
    # qty=0 means out of stock — must be accepted.
    _seed_ingredient_and_product(client)
    response = client.post("/pantry_item", json={**_full_pantry_payload(), "qty": 0})
    assert response.status_code == 200
    assert response.json()["qty"] == 0


def test_post_pantry_item_negative_qty_returns_422(client):
    _seed_ingredient_and_product(client)
    response = client.post("/pantry_item", json={**_full_pantry_payload(), "qty": -1})
    assert response.status_code == 422


def test_put_pantry_item_negative_qty_returns_422(client):
    _seed_ingredient_and_product(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"qty": -0.5})
    assert response.status_code == 422


def test_post_pantry_item_fractional_qty_round_trips(client):
    _seed_ingredient_and_product(client)
    response = client.post("/pantry_item", json={**_full_pantry_payload(), "qty": 0.5})
    assert response.status_code == 200
    assert response.json()["qty"] == 0.5
    assert client.get("/pantry_item/1").json()["qty"] == 0.5


def test_post_pantry_item_orphan_product_id_returns_409(client):
    _seed_ingredient_and_product(client)
    response = client.post("/pantry_item", json={**_full_pantry_payload(), "product_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced product or room does not exist."}


def test_put_pantry_item_orphan_product_id_returns_409(client):
    _seed_ingredient_and_product(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"product_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced product or room does not exist."}


def test_post_pantry_item_orphan_room_id_returns_409(client):
    _seed_ingredient_and_product(client)
    response = client.post("/pantry_item", json={**_full_pantry_payload(), "room_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced product or room does not exist."}


def test_put_pantry_item_orphan_room_id_returns_409(client):
    _seed_ingredient_and_product(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"room_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced product or room does not exist."}


def test_put_pantry_item_toggles_listed(client):
    _seed_ingredient_and_product(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    archive = client.put("/pantry_item/1", json={"listed": False})
    assert archive.status_code == 200
    assert archive.json()["listed"] is False
    restore = client.put("/pantry_item/1", json={"listed": True})
    assert restore.status_code == 200
    assert restore.json()["listed"] is True


def test_get_pantry_items_excludes_unlisted_by_default(client):
    _seed_ingredient_and_product(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    client.post("/pantry_item", json=_full_pantry_payload())
    client.put("/pantry_item/2", json={"listed": False})
    response = client.get("/pantry_items/")
    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [1]


def test_get_pantry_items_include_unlisted_returns_archived(client):
    _seed_ingredient_and_product(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    client.post("/pantry_item", json=_full_pantry_payload())
    client.put("/pantry_item/2", json={"listed": False})
    response = client.get("/pantry_items/", params={"include_unlisted": True})
    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [1, 2]


def test_get_pantry_items_filters_by_product_id(client):
    _seed_ingredient_and_product(client)
    _seed_product(client, barcode="0000000000017")
    client.post("/pantry_item", json=_full_pantry_payload(product_id=1))
    client.post("/pantry_item", json=_full_pantry_payload(product_id=2))
    response = client.get("/pantry_items/", params={"product_id": 1})
    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [1]


def test_get_pantry_items_filters_by_barcode(client):
    _seed_ingredient(client)
    _seed_product(client, barcode="036200002506")
    _seed_product(client, barcode="111111111111")
    _seed_product(client, barcode="0000000000017")
    client.post("/pantry_item", json=_full_pantry_payload(product_id=1))
    client.post("/pantry_item", json=_full_pantry_payload(product_id=2))
    client.post("/pantry_item", json=_full_pantry_payload(product_id=3))
    response = client.get("/pantry_items/", params={"barcode": "036200002506"})
    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [1]


def test_get_pantry_items_barcode_filter_no_match_returns_empty(client):
    _seed_ingredient_and_product(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.get("/pantry_items/", params={"barcode": "000000000000"})
    assert response.status_code == 200
    assert response.json() == []


def test_get_pantry_items_product_filter_with_unlisted(client):
    # The scan modal's exact query: product_id filter + include_unlisted=true
    # so archived instances remain matchable/restorable.
    _seed_ingredient_and_product(client)
    _seed_product(client, barcode="0000000000017")
    client.post("/pantry_item", json=_full_pantry_payload(product_id=1))
    client.post("/pantry_item", json=_full_pantry_payload(product_id=1))
    client.post("/pantry_item", json=_full_pantry_payload(product_id=2))
    client.put("/pantry_item/2", json={"listed": False})
    default_response = client.get("/pantry_items/", params={"product_id": 1})
    assert [item["id"] for item in default_response.json()] == [1]
    full_response = client.get(
        "/pantry_items/", params={"product_id": 1, "include_unlisted": True}
    )
    assert [item["id"] for item in full_response.json()] == [1, 2]


def test_post_pantry_item_for_ingredient_less_product_creates(client, session):
    product_id, store_id = _seed_ingredient_less_product(client, session)
    response = client.post("/pantry_item", json={"product_id": product_id, "qty": 1, "lastStocked": "2026-12-05"})
    assert response.status_code == 200
    product = response.json()["product"]
    assert product["ingredient_id"] is None
    assert product["store_id"] == store_id


def test_get_pantry_items_lists_ingredient_less_product(client, session):
    product_id, _ = _seed_ingredient_less_product(client, session)
    created = client.post("/pantry_item", json={"product_id": product_id, "qty": 1, "lastStocked": "2026-12-05"})
    assert created.status_code == 200
    item_id = created.json()["id"]

    listed = client.get("/pantry_items/")
    assert listed.status_code == 200
    assert item_id in [item["id"] for item in listed.json()]

    filtered = client.get("/pantry_items/", params={"barcode": INGREDIENT_LESS_BARCODE})
    assert filtered.status_code == 200
    assert item_id in [item["id"] for item in filtered.json()]
