import pytest
from httpx import Response
from sqlmodel import Session

from enums import massUnitsEnum, volumeUnitsEnum
from models.store import Store


def _seed_ingredient(client):
    client.post("/ingredient", json={"name": "pasta sauce"})


def _seed_store(session: Session) -> int:
    # For brevity the store is seeded through the shared session that the
    # `client` fixture also uses.
    store = Store(name="Costco", color="#2e7d32")
    session.add(store)
    session.commit()
    session.refresh(store)
    assert store.id is not None
    return store.id


def _full_product_payload():
    return {
        "barcode": "036200002506",
        "format": "ean_13",
        "name": "Old World Style Traditional Spaghetti Sauce",
        "brand": "Ragu",
        "containerSize": 24,
        "containerUnit": "fl oz",
        "ingredient_id": 1,
    }


def test_get_products_url_is_plural(client):
    response = client.get("/products/")
    assert response.status_code == 200
    assert response.json() == []


def test_post_product_creates(client):
    _seed_ingredient(client)
    response = client.post("/product", json=_full_product_payload())
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == 1
    assert body["barcode"] == "036200002506"
    assert body["format"] == "ean_13"
    assert body["name"] == "Old World Style Traditional Spaghetti Sauce"
    assert body["brand"] == "Ragu"
    assert body["description"] is None
    assert body["containerSize"] == 24
    assert body["containerUnit"] == "fl oz"
    assert body["ingredient_id"] == 1


def test_post_product_minimal_uses_defaults(client):
    _seed_ingredient(client)
    response = client.post("/product", json={"name": "loose apples", "ingredient_id": 1})
    assert response.status_code == 200
    body = response.json()
    assert body["barcode"] is None
    assert body["containerSize"] == 1
    assert body["containerUnit"] == "ea"
    assert body["ingredient_id"] == 1


def test_post_product_duplicate_barcode_returns_409_naming_barcode(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.post("/product", json=_full_product_payload())
    assert response.status_code == 409
    assert "036200002506" in response.json()["detail"]


def test_post_two_products_without_barcode_both_succeed(client):
    # SQLite allows multiple NULLs under UNIQUE — non-barcoded products must not collide.
    _seed_ingredient(client)
    first = client.post("/product", json={"name": "loose apples", "ingredient_id": 1})
    second = client.post("/product", json={"name": "loose pears", "ingredient_id": 1})
    assert first.status_code == 200
    assert second.status_code == 200


def test_post_product_orphan_ingredient_id_returns_409(client):
    response = client.post("/product", json={**_full_product_payload(), "ingredient_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced ingredient or store does not exist."}


def test_post_product_without_ingredient_id_creates(client):
    response = client.post("/product", json={"name": "Paper towels"})
    assert response.status_code == 200
    body = response.json()
    assert body["ingredient_id"] is None
    assert body["store_id"] is None
    assert body["storeOrder"] is None


def test_post_product_with_store_round_trips(client, session):
    store_id = _seed_store(session)
    create_response = client.post(
        "/product", json={"name": "Paper towels", "store_id": store_id, "storeOrder": 2.5}
    )
    assert create_response.status_code == 200
    product_id = create_response.json()["id"]
    body = client.get(f"/product/{product_id}").json()
    assert body["store_id"] == store_id
    assert body["storeOrder"] == 2.5


def test_post_product_orphan_store_id_returns_409(client):
    # No ingredient_id, so only the store FK can fail.
    response = client.post("/product", json={"name": "Paper towels", "store_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced ingredient or store does not exist."}


def test_post_product_whitespace_only_barcode_stored_as_null(client):
    # Barcode with only whitespace should normalize to None.
    _seed_ingredient(client)
    response = client.post("/product", json={"name": "test product", "barcode": "   ", "ingredient_id": 1})
    assert response.status_code == 200
    body = response.json()
    assert body["barcode"] is None
    # Verify it's stored as null in the database.
    get_response = client.get("/product/1")
    assert get_response.json()["barcode"] is None


def test_post_product_barcode_with_whitespace_trimmed(client):
    # Barcode with leading/trailing whitespace should be stripped.
    _seed_ingredient(client)
    response = client.post("/product", json={"name": "test product", "barcode": " 123 ", "ingredient_id": 1})
    assert response.status_code == 200
    body = response.json()
    assert body["barcode"] == "123"
    # Verify it's stored trimmed in the database.
    get_response = client.get("/product/1")
    assert get_response.json()["barcode"] == "123"


def test_get_product_by_id_returns_full_shape(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.get("/product/1")
    assert response.status_code == 200
    assert response.json() == {
        "id": 1,
        "barcode": "036200002506",
        "format": "ean_13",
        "name": "Old World Style Traditional Spaghetti Sauce",
        "brand": "Ragu",
        "description": None,
        "containerSize": 24,
        "containerUnit": "fl oz",
        "ingredient_id": 1,
        "store_id": None,
        "storeOrder": None,
    }


def test_get_product_missing_id_returns_404(client):
    response = client.get("/product/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Product not found."}


def test_get_product_by_barcode_hit(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.get("/product/by_barcode/036200002506")
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == 1
    assert body["barcode"] == "036200002506"


def test_get_product_by_barcode_ingredient_less_with_store(client, session):
    store_id = _seed_store(session)
    created = client.post(
        "/product",
        json={"barcode": "0123456789012", "format": "ean_13", "name": "Paper towels", "store_id": store_id},
    )
    assert created.status_code == 200
    response = client.get("/product/by_barcode/0123456789012")
    assert response.status_code == 200
    body = response.json()
    assert body["ingredient_id"] is None
    assert body["store_id"] == store_id


def test_get_product_by_barcode_miss_returns_404(client):
    response = client.get("/product/by_barcode/000000000000")
    assert response.status_code == 404
    assert response.json() == {"detail": "Product not found."}


def test_put_product_partial_preserves_unspecified_fields(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"containerSize": 45.5})
    assert response.status_code == 200
    body = response.json()
    assert body["containerSize"] == 45.5
    assert body["barcode"] == "036200002506"
    assert body["name"] == "Old World Style Traditional Spaghetti Sauce"
    assert body["brand"] == "Ragu"
    assert body["ingredient_id"] == 1


def test_put_product_missing_id_returns_404(client):
    response = client.put("/product/999", json={"name": "ghost"})
    assert response.status_code == 404
    assert response.json() == {"detail": "Product not found."}


def test_put_product_duplicate_barcode_returns_409(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    client.post("/product", json={"name": "other sauce", "barcode": "111111111111", "ingredient_id": 1})
    response = client.put("/product/2", json={"barcode": "036200002506"})
    assert response.status_code == 409
    assert "036200002506" in response.json()["detail"]


def test_put_product_attaches_barcode_to_barcode_less_product(client):
    _seed_ingredient(client)
    product_id = client.post("/product", json={"name": "Strawberries", "ingredient_id": 1}).json()["id"]
    response = client.put(f"/product/{product_id}", json={"barcode": "033383000016", "format": "upc_a"})
    assert response.status_code == 200
    body = response.json()
    assert body["barcode"] == "033383000016"
    assert body["format"] == "upc_a"
    assert body["name"] == "Strawberries"


def test_put_duplicate_barcode_onto_barcode_less_product_leaves_it_null(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    product_id = client.post("/product", json={"name": "Strawberries", "ingredient_id": 1}).json()["id"]
    response = client.put(f"/product/{product_id}", json={"barcode": "036200002506", "format": "ean_13"})
    assert response.status_code == 409
    assert "036200002506" in response.json()["detail"]
    stored = client.get(f"/product/{product_id}").json()
    assert stored["barcode"] is None
    assert stored["format"] is None


def test_put_product_orphan_ingredient_id_returns_409(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"ingredient_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced ingredient or store does not exist."}


def test_put_product_orphan_store_id_returns_409(client):
    product_id = client.post("/product", json={"name": "Paper towels"}).json()["id"]
    response = client.put(f"/product/{product_id}", json={"store_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced ingredient or store does not exist."}


def test_put_product_sets_and_clears_store(client, session):
    store_id = _seed_store(session)
    product_id = client.post("/product", json={"name": "Paper towels"}).json()["id"]
    set_response = client.put(f"/product/{product_id}", json={"store_id": store_id, "storeOrder": 1.0})
    assert set_response.status_code == 200
    assert set_response.json()["store_id"] == store_id
    assert set_response.json()["storeOrder"] == 1.0
    clear_response = client.put(f"/product/{product_id}", json={"store_id": None, "storeOrder": None})
    assert clear_response.status_code == 200
    assert clear_response.json()["store_id"] is None
    assert clear_response.json()["storeOrder"] is None


# JSON cannot encode non-finite floats, so these bodies are sent raw; Python's
# json parser accepts the Infinity/-Infinity/NaN literals.
@pytest.mark.parametrize("non_finite", ["Infinity", "-Infinity", "NaN"])
def test_post_product_non_finite_storeOrder_returns_422(client, non_finite):
    response = client.post(
        "/product",
        content=f'{{"name": "Paper towels", "storeOrder": {non_finite}}}',
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert isinstance(detail, list) and detail
    assert detail[0]["loc"] == ["body", "storeOrder"]


@pytest.mark.parametrize("non_finite", ["Infinity", "-Infinity", "NaN"])
def test_put_product_non_finite_storeOrder_returns_422(client, non_finite):
    product_id = client.post("/product", json={"name": "Paper towels"}).json()["id"]
    response = client.put(
        f"/product/{product_id}",
        content=f'{{"storeOrder": {non_finite}}}',
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert isinstance(detail, list) and detail
    assert detail[0]["loc"] == ["body", "storeOrder"]


def test_put_product_zero_containerSize_returns_422(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"containerSize": 0})
    assert response.status_code == 422


def test_post_product_negative_containerSize_returns_422(client):
    _seed_ingredient(client)
    response = client.post("/product", json={**_full_product_payload(), "containerSize": -1})
    assert response.status_code == 422
    # The app-wide RequestValidationError handler must keep FastAPI's default
    # `detail` list of errors with `loc` and `msg` for ordinary validation errors.
    detail = response.json()["detail"]
    assert isinstance(detail, list) and detail
    assert detail[0]["loc"] == ["body", "containerSize"]
    assert isinstance(detail[0]["msg"], str) and detail[0]["msg"]


def test_put_product_negative_containerSize_returns_422(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"containerSize": -1})
    assert response.status_code == 422


def test_put_product_explicit_null_name_returns_422(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"name": None})
    assert response.status_code == 422
    assert "name cannot be null" in response.text


def test_put_product_explicit_null_containerSize_returns_422(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"containerSize": None})
    assert response.status_code == 422
    assert "containerSize cannot be null" in response.text


def test_put_product_explicit_null_containerUnit_returns_422(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"containerUnit": None})
    assert response.status_code == 422
    assert "containerUnit cannot be null" in response.text


def test_put_product_explicit_null_ingredient_id_clears_it(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"ingredient_id": None})
    assert response.status_code == 200
    assert response.json()["ingredient_id"] is None


def test_put_product_whitespace_only_barcode_stored_as_null(client):
    # PUT barcode with only whitespace should normalize to None.
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"barcode": "   "})
    assert response.status_code == 200
    body = response.json()
    assert body["barcode"] is None
    # Verify it's stored as null in the database.
    get_response = client.get("/product/1")
    assert get_response.json()["barcode"] is None


def test_put_product_barcode_with_whitespace_trimmed(client):
    # PUT barcode with leading/trailing whitespace should be stripped.
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"barcode": " 987654321098 "})
    assert response.status_code == 200
    body = response.json()
    assert body["barcode"] == "987654321098"
    # Verify it's stored trimmed in the database.
    get_response = client.get("/product/1")
    assert get_response.json()["barcode"] == "987654321098"


def test_delete_product_removes(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    delete_response = client.delete("/product/1")
    assert delete_response.status_code == 200
    assert delete_response.json()["id"] == 1
    get_response = client.get("/product/1")
    assert get_response.status_code == 404


def test_delete_product_missing_id_returns_404(client):
    response = client.delete("/product/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Product not found."}


def test_delete_product_referenced_by_pantry_item_returns_409(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    client.post(
        "/pantry_item",
        json={
            "qty": 0.5,
            "lastStocked": "2026-07-01",
            "product_id": 1,
        },
    )
    response = client.delete("/product/1")
    assert response.status_code == 409
    assert response.json() == {"detail": "Product is referenced by another resource."}
    # Product must still exist after the failed delete.
    assert client.get("/product/1").status_code == 200


def test_post_product_invalid_container_unit_returns_422(client):
    # "sack" is not a member of massUnitsEnum, volumeUnitsEnum or countUnitsEnum.
    _seed_ingredient(client)
    response = client.post("/product", json={**_full_product_payload(), "containerUnit": "sack"})
    assert response.status_code == 422


def test_put_product_invalid_container_unit_returns_422(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"containerUnit": "sack"})
    assert response.status_code == 422


PACKAGING_UNITS = ["jar", "box", "bag", "can", "bottle", "carton", "pkg"]
MEASURE_AND_EACH_UNITS = (
    [member.value for member in massUnitsEnum] + [member.value for member in volumeUnitsEnum] + ["ea"]
)


def _assert_container_unit_422(response: Response) -> None:
    # ContainerUnit is a union, so Pydantic appends the member tag (e.g.
    # "str-enum[massUnitsEnum]") as a third loc element; compare only the first two.
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert isinstance(detail, list) and detail
    for error in detail:
        assert error["loc"][:2] == ["body", "containerUnit"]


@pytest.mark.parametrize("packaging_unit", PACKAGING_UNITS)
def test_post_product_rejects_packaging_unit_returns_422(client, packaging_unit):
    # F31 removed the packaging descriptors from ContainerUnit.
    _seed_ingredient(client)
    response = client.post("/product", json={**_full_product_payload(), "containerUnit": packaging_unit})
    _assert_container_unit_422(response)


@pytest.mark.parametrize("packaging_unit", PACKAGING_UNITS)
def test_put_product_rejects_packaging_unit_returns_422(client, packaging_unit):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"containerUnit": packaging_unit})
    _assert_container_unit_422(response)


@pytest.mark.parametrize("container_unit", MEASURE_AND_EACH_UNITS)
def test_post_product_accepts_every_measure_and_each_unit(client, container_unit):
    _seed_ingredient(client)
    response = client.post("/product", json={**_full_product_payload(), "containerUnit": container_unit})
    assert response.status_code == 200
    assert response.json()["containerUnit"] == container_unit


@pytest.mark.parametrize("container_unit", MEASURE_AND_EACH_UNITS)
def test_put_product_accepts_every_measure_and_each_unit(client, container_unit):
    # Guards the update-path typing of ProductUpdate.
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"containerUnit": container_unit})
    assert response.status_code == 200
    assert response.json()["containerUnit"] == container_unit


MOVE_BARCODE = "036200002506"


def _create_product(client, **overrides) -> int:
    response = client.post("/product", json={**_full_product_payload(), **overrides})
    assert response.status_code == 200
    return response.json()["id"]


def test_move_barcode_takes_it_from_the_owner(client):
    _seed_ingredient(client)
    target_id = _create_product(client, barcode=None, format=None)
    owner_id = _create_product(client, barcode=MOVE_BARCODE)
    # SQLAlchemy orders UPDATEs by primary key, so with the owner's id higher
    # only the router's explicit flush() clears it before the target takes the barcode.
    assert owner_id > target_id

    response = client.post(
        f"/product/{target_id}/barcode", json={"barcode": MOVE_BARCODE, "format": "upc_a"}
    )
    assert response.status_code == 200
    assert response.json()["barcode"] == MOVE_BARCODE
    assert response.json()["format"] == "upc_a"

    owner = client.get(f"/product/{owner_id}").json()
    assert owner["barcode"] is None
    assert owner["format"] is None


def test_move_barcode_to_product_when_unowned(client):
    _seed_ingredient(client)
    target_id = _create_product(client, barcode=None, format=None)

    response = client.post(
        f"/product/{target_id}/barcode", json={"barcode": MOVE_BARCODE, "format": "upc_a"}
    )
    assert response.status_code == 200
    assert response.json()["barcode"] == MOVE_BARCODE
    assert response.json()["format"] == "upc_a"


def test_move_barcode_onto_its_current_owner_is_a_no_op(client):
    _seed_ingredient(client)
    owner_id = _create_product(client, barcode=MOVE_BARCODE)

    response = client.post(
        f"/product/{owner_id}/barcode", json={"barcode": MOVE_BARCODE, "format": "ean_13"}
    )
    assert response.status_code == 200
    assert response.json()["format"] == "ean_13"
    assert client.get(f"/product/{owner_id}").json()["barcode"] == MOVE_BARCODE


def test_move_barcode_unknown_product_returns_404(client):
    response = client.post("/product/999/barcode", json={"barcode": MOVE_BARCODE})
    assert response.status_code == 404
    assert response.json()["detail"] == "Product not found."


def test_move_barcode_blank_returns_422(client):
    _seed_ingredient(client)
    owner_id = _create_product(client, barcode=MOVE_BARCODE)
    target_id = _create_product(client, barcode=None, format=None)

    response = client.post(f"/product/{target_id}/barcode", json={"barcode": "   "})
    assert response.status_code == 422
    assert client.get(f"/product/{owner_id}").json()["barcode"] == MOVE_BARCODE
