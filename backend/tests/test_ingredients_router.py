def test_get_ingredients_empty_returns_empty_list(client):
    response = client.get("/ingredients/")
    assert response.status_code == 200
    assert response.json() == []


def test_post_ingredient_with_only_name_creates(client):
    response = client.post("/ingredient", json={"name": "strawberries"})
    assert response.status_code == 200
    assert response.json() == {
        "id": 1,
        "name": "strawberries",
        "qualifiers": None,
        "density": None,
        "massUnit": None,
        "volumeUnit": None,
    }


def test_post_ingredient_with_all_fields_creates(client):
    response = client.post(
        "/ingredient",
        json={
            "name": "butter",
            "qualifiers": ["unsalted"],
            "density": 14.125,
            "massUnit": "g",
            "volumeUnit": "tbsp",
        },
    )
    assert response.status_code == 200
    assert response.json() == {
        "id": 1,
        "name": "butter",
        "qualifiers": ["unsalted"],
        "density": 14.125,
        "massUnit": "g",
        "volumeUnit": "tbsp",
    }


def test_get_ingredient_by_id_returns_full_shape(client):
    client.post(
        "/ingredient",
        json={
            "name": "butter",
            "qualifiers": ["unsalted"],
            "density": 14.125,
            "massUnit": "g",
            "volumeUnit": "tbsp",
        },
    )
    response = client.get("/ingredient/1")
    assert response.status_code == 200
    assert response.json() == {
        "id": 1,
        "name": "butter",
        "qualifiers": ["unsalted"],
        "density": 14.125,
        "massUnit": "g",
        "volumeUnit": "tbsp",
    }


def test_get_ingredient_missing_id_returns_404(client):
    response = client.get("/ingredient/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Ingredient not found."}


def test_put_ingredient_partial_preserves_other_fields(client):
    client.post(
        "/ingredient",
        json={
            "name": "butter",
            "qualifiers": ["unsalted"],
            "density": 14.125,
            "massUnit": "g",
            "volumeUnit": "tbsp",
        },
    )
    response = client.put("/ingredient/1", json={"density": 20.0})
    assert response.status_code == 200
    assert response.json() == {
        "id": 1,
        "name": "butter",
        "qualifiers": ["unsalted"],
        "density": 20.0,
        "massUnit": "g",
        "volumeUnit": "tbsp",
    }


def test_put_ingredient_invalid_mass_unit_returns_422(client):
    client.post("/ingredient", json={"name": "butter"})
    response = client.put("/ingredient/1", json={"massUnit": "INVALID"})
    assert response.status_code == 422


def test_put_ingredient_invalid_volume_unit_returns_422(client):
    client.post("/ingredient", json={"name": "butter"})
    response = client.put("/ingredient/1", json={"volumeUnit": "INVALID"})
    assert response.status_code == 422


def test_put_ingredient_missing_id_returns_404(client):
    response = client.put("/ingredient/999", json={"name": "x"})
    assert response.status_code == 404
    assert response.json() == {"detail": "Ingredient not found."}


def test_delete_ingredient_removes(client):
    client.post("/ingredient", json={"name": "strawberries"})
    delete_response = client.delete("/ingredient/1")
    assert delete_response.status_code == 200
    assert delete_response.json()["id"] == 1
    get_response = client.get("/ingredient/1")
    assert get_response.status_code == 404


def test_delete_ingredient_missing_id_returns_404(client):
    response = client.delete("/ingredient/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Ingredient not found."}


def test_delete_ingredient_with_referenced_pantry_item_returns_409(client):
    client.post("/ingredient", json={"name": "strawberries"})
    client.post(
        "/pantry_item",
        json={
            "qty": 2,
            "containerSize": 8,
            "containerUnit": "ozm",
            "lastStocked": "2026-05-01",
            "ingredient_id": 1,
        },
    )
    response = client.delete("/ingredient/1")
    assert response.status_code == 409
    assert response.json() == {"detail": "Ingredient is referenced by another resource."}
