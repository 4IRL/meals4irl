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
    response = client.post("/product", json={"name": "loose apples"})
    assert response.status_code == 200
    body = response.json()
    assert body["barcode"] is None
    assert body["containerSize"] == 1
    assert body["containerUnit"] == "each"
    assert body["ingredient_id"] is None


def test_post_product_duplicate_barcode_returns_409_naming_barcode(client):
    _seed_ingredient(client)
    client.post("/product", json=_full_product_payload())
    response = client.post("/product", json=_full_product_payload())
    assert response.status_code == 409
    assert "036200002506" in response.json()["detail"]


def test_post_two_products_without_barcode_both_succeed(client):
    # SQLite allows multiple NULLs under UNIQUE — non-barcoded products must not collide.
    first = client.post("/product", json={"name": "loose apples"})
    second = client.post("/product", json={"name": "loose pears"})
    assert first.status_code == 200
    assert second.status_code == 200


def test_post_product_orphan_ingredient_id_returns_409(client):
    response = client.post("/product", json={**_full_product_payload(), "ingredient_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Ingredient does not exist."}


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
    client.post("/product", json={"name": "other sauce", "barcode": "111111111111"})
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
