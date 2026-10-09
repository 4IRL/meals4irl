def _seed_ingredient(client):
    client.post("/ingredient", json={"name": "strawberries"})


def _full_pantry_payload():
    return {
        "qty": 2,
        "containerSize": 8,
        "containerUnit": "ozm",
        "lastStocked": "2026-05-01",
        "ingredient_id": 1,
    }


def test_get_pantry_items_url_is_plural(client):
    response = client.get("/pantry_items/")
    assert response.status_code == 200


def test_get_pantry_items_empty_returns_empty_list(client):
    response = client.get("/pantry_items/")
    assert response.json() == []


def test_post_pantry_item_creates(client):
    _seed_ingredient(client)
    response = client.post("/pantry_item", json=_full_pantry_payload())
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == 1
    assert body["qty"] == 2
    assert body["containerSize"] == 8
    assert body["containerUnit"] == "ozm"
    assert body["lastStocked"] == "2026-05-01"
    assert body["ingredient_id"] == 1
    assert body["brand"] is None
    assert body["store"] is None
    assert body["expiryDate"] is None


def test_post_pantry_item_missing_ingredient_id_returns_422(client):
    response = client.post(
        "/pantry_item",
        json={
            "qty": 2,
            "containerSize": 8,
            "containerUnit": "ozm",
            "lastStocked": "2026-05-01",
        },
    )
    assert response.status_code == 422


def test_post_pantry_item_with_optional_fields_round_trips(client):
    _seed_ingredient(client)
    response = client.post(
        "/pantry_item",
        json={
            **_full_pantry_payload(),
            "brand": "Driscoll's",
            "store": "Costco",
            "expiryDate": "2026-05-08",
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["brand"] == "Driscoll's"
    assert body["store"] == "Costco"
    assert body["expiryDate"] == "2026-05-08"


def test_get_pantry_item_by_id_returns_full_shape(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.get("/pantry_item/1")
    assert response.status_code == 200
    body = response.json()
    assert body == {
        "id": 1,
        "qty": 2,
        "containerSize": 8,
        "containerUnit": "ozm",
        "lastStocked": "2026-05-01",
        "ingredient_id": 1,
        "product_id": None,
        "room_id": None,
        "listed": True,
        "brand": None,
        "store": None,
        "expiryDate": None,
    }


def test_get_pantry_item_missing_id_returns_404(client):
    response = client.get("/pantry_item/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Pantry item not found."}


def test_put_pantry_item_partial_preserves_unspecified_fields(client):
    _seed_ingredient(client)
    client.post(
        "/pantry_item",
        json={
            **_full_pantry_payload(),
            "brand": "Driscoll's",
            "store": "Costco",
            "expiryDate": "2026-05-08",
        },
    )
    response = client.put("/pantry_item/1", json={"qty": 1})
    assert response.status_code == 200
    body = response.json()
    assert body["qty"] == 1
    assert body["containerSize"] == 8
    assert body["containerUnit"] == "ozm"
    assert body["lastStocked"] == "2026-05-01"
    assert body["brand"] == "Driscoll's"
    assert body["store"] == "Costco"
    assert body["expiryDate"] == "2026-05-08"
    assert body["ingredient_id"] == 1


def test_put_pantry_item_explicit_null_clears_optional_fields(client):
    # EditPantryItemModal clears brand/store by sending explicit nulls; apply_update's
    # exclude_unset semantics must treat them as "set to null", not "unset".
    _seed_ingredient(client)
    client.post(
        "/pantry_item",
        json={
            **_full_pantry_payload(),
            "brand": "Driscoll's",
            "store": "Costco",
        },
    )
    response = client.put("/pantry_item/1", json={"brand": None, "store": None})
    assert response.status_code == 200
    body = response.json()
    assert body["brand"] is None
    assert body["store"] is None
    get_body = client.get("/pantry_item/1").json()
    assert get_body["brand"] is None
    assert get_body["store"] is None


def test_put_pantry_item_missing_id_returns_404(client):
    response = client.put("/pantry_item/999", json={"qty": 1})
    assert response.status_code == 404
    assert response.json() == {"detail": "Pantry item not found."}


def test_delete_pantry_item_removes(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    delete_response = client.delete("/pantry_item/1")
    assert delete_response.status_code == 200
    assert delete_response.json()["id"] == 1
    get_response = client.get("/pantry_item/1")
    assert get_response.status_code == 404


def test_delete_pantry_item_missing_id_returns_404(client):
    response = client.delete("/pantry_item/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Pantry item not found."}


def test_put_pantry_item_explicit_null_lastStocked_returns_422(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"lastStocked": None})
    assert response.status_code == 422
    assert "lastStocked cannot be null" in response.text


def test_put_pantry_item_explicit_null_qty_returns_422(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"qty": None})
    assert response.status_code == 422
    assert "qty cannot be null" in response.text


def test_put_pantry_item_explicit_null_containerSize_returns_422(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"containerSize": None})
    assert response.status_code == 422
    assert "containerSize cannot be null" in response.text


def test_put_pantry_item_explicit_null_containerUnit_returns_422(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"containerUnit": None})
    assert response.status_code == 422
    assert "containerUnit cannot be null" in response.text


def test_put_pantry_item_explicit_null_ingredient_id_returns_422(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"ingredient_id": None})
    assert response.status_code == 422
    assert "ingredient_id cannot be null" in response.text


def test_put_pantry_item_explicit_null_listed_returns_422(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"listed": None})
    assert response.status_code == 422
    assert "listed cannot be null" in response.text


def test_post_pantry_item_orphan_ingredient_id_returns_409(client):
    payload = {**_full_pantry_payload(), "ingredient_id": 999}
    response = client.post("/pantry_item", json=payload)
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced ingredient, product, or room does not exist."}


def test_put_pantry_item_orphan_ingredient_id_returns_409(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"ingredient_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced ingredient, product, or room does not exist."}


def test_post_pantry_item_zero_containerSize_returns_422(client):
    _seed_ingredient(client)
    response = client.post("/pantry_item", json={**_full_pantry_payload(), "containerSize": 0})
    assert response.status_code == 422


def test_post_pantry_item_negative_containerSize_returns_422(client):
    _seed_ingredient(client)
    response = client.post("/pantry_item", json={**_full_pantry_payload(), "containerSize": -1})
    assert response.status_code == 422


def test_put_pantry_item_zero_containerSize_returns_422(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"containerSize": 0})
    assert response.status_code == 422


def test_put_pantry_item_negative_containerSize_returns_422(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"containerSize": -1})
    assert response.status_code == 422


def test_post_pantry_item_zero_qty_is_valid(client):
    # qty=0 means out of stock — must be accepted.
    _seed_ingredient(client)
    response = client.post("/pantry_item", json={**_full_pantry_payload(), "qty": 0})
    assert response.status_code == 200
    assert response.json()["qty"] == 0


def test_post_pantry_item_negative_qty_returns_422(client):
    _seed_ingredient(client)
    response = client.post("/pantry_item", json={**_full_pantry_payload(), "qty": -1})
    assert response.status_code == 422


def test_put_pantry_item_negative_qty_returns_422(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"qty": -0.5})
    assert response.status_code == 422


def _seed_product(client, barcode="036200002506"):
    client.post(
        "/product",
        json={"barcode": barcode, "name": "Spaghetti Sauce", "containerSize": 24, "containerUnit": "fl oz", "ingredient_id": 1},
    )


def test_post_pantry_item_fractional_qty_round_trips(client):
    _seed_ingredient(client)
    response = client.post("/pantry_item", json={**_full_pantry_payload(), "qty": 0.5})
    assert response.status_code == 200
    assert response.json()["qty"] == 0.5
    assert client.get("/pantry_item/1").json()["qty"] == 0.5


def test_post_pantry_item_with_product_and_room_round_trips(client):
    _seed_ingredient(client)
    _seed_product(client)
    client.post("/room", json={"name": "Pantry"})
    response = client.post(
        "/pantry_item", json={**_full_pantry_payload(), "product_id": 1, "room_id": 1}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["product_id"] == 1
    assert body["room_id"] == 1
    assert body["listed"] is True


def test_post_pantry_item_orphan_product_id_returns_409(client):
    _seed_ingredient(client)
    response = client.post("/pantry_item", json={**_full_pantry_payload(), "product_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced ingredient, product, or room does not exist."}


def test_put_pantry_item_orphan_product_id_returns_409(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"product_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced ingredient, product, or room does not exist."}


def test_post_pantry_item_orphan_room_id_returns_409(client):
    _seed_ingredient(client)
    response = client.post("/pantry_item", json={**_full_pantry_payload(), "room_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced ingredient, product, or room does not exist."}


def test_put_pantry_item_orphan_room_id_returns_409(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"room_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced ingredient, product, or room does not exist."}


def test_put_pantry_item_toggles_listed(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    archive = client.put("/pantry_item/1", json={"listed": False})
    assert archive.status_code == 200
    assert archive.json()["listed"] is False
    restore = client.put("/pantry_item/1", json={"listed": True})
    assert restore.status_code == 200
    assert restore.json()["listed"] is True


def test_get_pantry_items_excludes_unlisted_by_default(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    client.post("/pantry_item", json=_full_pantry_payload())
    client.put("/pantry_item/2", json={"listed": False})
    response = client.get("/pantry_items/")
    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [1]


def test_get_pantry_items_include_unlisted_returns_archived(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    client.post("/pantry_item", json=_full_pantry_payload())
    client.put("/pantry_item/2", json={"listed": False})
    response = client.get("/pantry_items/", params={"include_unlisted": True})
    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [1, 2]


def test_get_pantry_items_filters_by_product_id(client):
    _seed_ingredient(client)
    _seed_product(client)
    client.post("/pantry_item", json={**_full_pantry_payload(), "product_id": 1})
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.get("/pantry_items/", params={"product_id": 1})
    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [1]


def test_get_pantry_items_filters_by_barcode(client):
    _seed_ingredient(client)
    _seed_product(client, barcode="036200002506")
    _seed_product(client, barcode="111111111111")
    client.post("/pantry_item", json={**_full_pantry_payload(), "product_id": 1})
    client.post("/pantry_item", json={**_full_pantry_payload(), "product_id": 2})
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.get("/pantry_items/", params={"barcode": "036200002506"})
    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [1]


def test_get_pantry_items_barcode_filter_no_match_returns_empty(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.get("/pantry_items/", params={"barcode": "000000000000"})
    assert response.status_code == 200
    assert response.json() == []


def test_get_pantry_items_product_filter_with_unlisted(client):
    # The scan modal's exact query: product_id filter + include_unlisted=true
    # so archived instances remain matchable/restorable.
    _seed_ingredient(client)
    _seed_product(client)
    client.post("/pantry_item", json={**_full_pantry_payload(), "product_id": 1})
    client.post("/pantry_item", json={**_full_pantry_payload(), "product_id": 1})
    client.put("/pantry_item/2", json={"listed": False})
    default_response = client.get("/pantry_items/", params={"product_id": 1})
    assert [item["id"] for item in default_response.json()] == [1]
    full_response = client.get(
        "/pantry_items/", params={"product_id": 1, "include_unlisted": True}
    )
    assert [item["id"] for item in full_response.json()] == [1, 2]


def test_post_pantry_item_invalid_container_unit_returns_422(client):
    # "sack" is not a member of massUnitsEnum, volumeUnitsEnum, or eachUnitsEnum.
    _seed_ingredient(client)
    response = client.post("/pantry_item", json={**_full_pantry_payload(), "containerUnit": "sack"})
    assert response.status_code == 422


def test_put_pantry_item_invalid_container_unit_returns_422(client):
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    response = client.put("/pantry_item/1", json={"containerUnit": "sack"})
    assert response.status_code == 422


def test_post_pantry_item_accepts_each_packaging_unit(client):
    # Every new eachUnitsEnum packaging member must be individually accepted on POST.
    _seed_ingredient(client)
    for packaging_unit in ["jar", "box", "bag", "can", "bottle", "carton", "pkg"]:
        response = client.post(
            "/pantry_item", json={**_full_pantry_payload(), "containerUnit": packaging_unit}
        )
        assert response.status_code == 200, f"containerUnit '{packaging_unit}' was rejected"
        assert response.json()["containerUnit"] == packaging_unit


def test_put_pantry_item_accepts_each_packaging_unit(client):
    # Every new eachUnitsEnum packaging member must be individually accepted on PUT,
    # guarding the update-path typing of PantryItemUpdate.
    _seed_ingredient(client)
    client.post("/pantry_item", json=_full_pantry_payload())
    for packaging_unit in ["jar", "box", "bag", "can", "bottle", "carton", "pkg"]:
        response = client.put("/pantry_item/1", json={"containerUnit": packaging_unit})
        assert response.status_code == 200, f"containerUnit '{packaging_unit}' was rejected"
        assert response.json()["containerUnit"] == packaging_unit
