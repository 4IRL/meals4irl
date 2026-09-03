def _seed_ingredient(client):
    client.post("/ingredient", json={"name": "pasta sauce"})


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
    assert response.json() == {"detail": "Ingredient does not exist."}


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


def test_put_product_orphan_ingredient_id_returns_409(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"ingredient_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Ingredient does not exist."}


def test_put_product_zero_containerSize_returns_422(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"containerSize": 0})
    assert response.status_code == 422


def test_post_product_negative_containerSize_returns_422(client):
    _seed_ingredient(client)
    response = client.post("/product", json={**_full_product_payload(), "containerSize": -1})
    assert response.status_code == 422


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


def test_put_product_explicit_null_ingredient_id_returns_422(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"ingredient_id": None})
    assert response.status_code == 422
    assert "ingredient_id cannot be null" in response.text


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
            "containerSize": 24,
            "containerUnit": "fl oz",
            "lastStocked": "2026-07-01",
            "ingredient_id": 1,
            "product_id": 1,
        },
    )
    response = client.delete("/product/1")
    assert response.status_code == 409
    assert response.json() == {"detail": "Product is referenced by another resource."}
    # Product must still exist after the failed delete.
    assert client.get("/product/1").status_code == 200


def test_post_product_invalid_container_unit_returns_422(client):
    # "sack" is not a member of massUnitsEnum, volumeUnitsEnum, or eachUnitsEnum.
    _seed_ingredient(client)
    response = client.post("/product", json={**_full_product_payload(), "containerUnit": "sack"})
    assert response.status_code == 422


def test_put_product_invalid_container_unit_returns_422(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.put("/product/1", json={"containerUnit": "sack"})
    assert response.status_code == 422


def test_post_product_accepts_each_packaging_unit(client):
    # Every new eachUnitsEnum packaging member must be individually accepted on POST.
    # No barcode in the payload — barcodes are UNIQUE and NULLs don't collide.
    _seed_ingredient(client)
    for packaging_unit in ["jar", "box", "bag", "can", "bottle", "carton", "pkg"]:
        response = client.post(
            "/product",
            json={"name": f"{packaging_unit} product", "containerUnit": packaging_unit, "ingredient_id": 1},
        )
        assert response.status_code == 200, f"containerUnit '{packaging_unit}' was rejected"
        assert response.json()["containerUnit"] == packaging_unit


def test_put_product_accepts_each_packaging_unit(client):
    # Every new eachUnitsEnum packaging member must be individually accepted on PUT,
    # guarding the update-path typing of ProductUpdate.
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    for packaging_unit in ["jar", "box", "bag", "can", "bottle", "carton", "pkg"]:
        response = client.put("/product/1", json={"containerUnit": packaging_unit})
        assert response.status_code == 200, f"containerUnit '{packaging_unit}' was rejected"
        assert response.json()["containerUnit"] == packaging_unit
