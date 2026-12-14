import pytest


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


def test_delete_ingredient_with_referenced_product_returns_409(client):
    client.post("/ingredient", json={"name": "strawberries"})
    client.post(
        "/product",
        json={"name": "Strawberries", "containerSize": 8, "containerUnit": "ozm", "ingredient_id": 1},
    )
    response = client.delete("/ingredient/1")
    assert response.status_code == 409
    assert response.json() == {"detail": "Ingredient is referenced by another resource."}


def _create_recipe_kind(client) -> int:
    response = client.post("/recipe_kind", json={"name": "Baking", "color": "#3b82f6"})
    assert response.status_code == 200
    return response.json()["id"]


def _post_recipe(client, payload: dict) -> dict:
    response = client.post("/recipe", json=payload)
    assert response.status_code == 200
    return response.json()


def test_delete_ingredient_used_by_recipe_line_returns_409_and_changes_nothing(client):
    recipe_kind_id = _create_recipe_kind(client)
    for name in ("oil", "butter", "flour"):
        assert client.post("/ingredient", json={"name": name}).status_code == 200
    cake = _post_recipe(
        client,
        {
            "title": "Cake",
            "recipe_kind_id": recipe_kind_id,
            "recipeIngredients": [
                {"ingredient_id": 1, "order": 0, "qty": 100, "unit": "g"},
                {"ingredient_id": 3, "order": 1},
            ],
            "instructions": [
                {
                    "order": 0,
                    "content": [{"t": "text", "v": "Mix "}, {"t": "ref", "ingredient_index": 0}],
                }
            ],
        },
    )
    bread = _post_recipe(
        client,
        {
            "title": "Bread",
            "recipe_kind_id": recipe_kind_id,
            "recipeIngredients": [{"ingredient_id": 1, "order": 0}],
        },
    )
    cake_oil_line_id = next(
        line["id"] for line in cake["recipeIngredients"] if line["ingredient_id"] == 1
    )
    substitutes_url = f"/recipe/{cake['id']}/ingredient-line/{cake_oil_line_id}/substitutes/"
    substitute_response = client.post(
        f"/recipe/{cake['id']}/ingredient-line/{cake_oil_line_id}/substitute/2"
    )
    assert substitute_response.status_code == 200
    cake_before = client.get(f"/recipe/{cake['id']}").json()
    bread_before = client.get(f"/recipe/{bread['id']}").json()
    substitutes_before = client.get(substitutes_url).json()
    assert substitutes_before != []

    response = client.delete("/ingredient/1")

    assert response.status_code == 409
    assert response.json() == {
        "detail": "Ingredient is used by recipes: Bread, Cake. "
        "Replace it on those recipes before deleting it."
    }
    assert client.get("/ingredient/1").status_code == 200
    assert client.get(f"/recipe/{cake['id']}").json() == cake_before
    assert client.get(f"/recipe/{bread['id']}").json() == bread_before
    assert client.get(substitutes_url).json() == substitutes_before


def test_delete_ingredient_used_twice_in_one_recipe_names_it_once(client):
    recipe_kind_id = _create_recipe_kind(client)
    assert client.post("/ingredient", json={"name": "oil"}).status_code == 200
    _post_recipe(
        client,
        {
            "title": "Cake",
            "recipe_kind_id": recipe_kind_id,
            "recipeIngredients": [
                {"ingredient_id": 1, "order": 0},
                {"ingredient_id": 1, "order": 1},
            ],
        },
    )

    response = client.delete("/ingredient/1")

    assert response.status_code == 409
    assert response.json() == {
        "detail": "Ingredient is used by recipes: Cake. "
        "Replace it on those recipes before deleting it."
    }


def test_delete_ingredient_used_by_recipe_and_product_returns_recipe_409(client):
    recipe_kind_id = _create_recipe_kind(client)
    assert client.post("/ingredient", json={"name": "strawberries"}).status_code == 200
    _post_recipe(
        client,
        {
            "title": "Cake",
            "recipe_kind_id": recipe_kind_id,
            "recipeIngredients": [{"ingredient_id": 1, "order": 0}],
        },
    )
    product_response = client.post(
        "/product",
        json={"name": "Strawberries", "containerSize": 8, "containerUnit": "ozm", "ingredient_id": 1},
    )
    assert product_response.status_code == 200

    response = client.delete("/ingredient/1")

    assert response.status_code == 409
    assert response.json() == {
        "detail": "Ingredient is used by recipes: Cake. "
        "Replace it on those recipes before deleting it."
    }
    assert client.get("/ingredient/1").status_code == 200


def test_get_ingredient_convert_same_family_mass(client):
    client.post("/ingredient", json={"name": "flour"})
    response = client.get(
        "/ingredient/1/convert", params={"qty": 1, "from_unit": "kg", "to_unit": "g"}
    )
    assert response.status_code == 200
    assert response.json() == {
        "ingredient_id": 1,
        "qty": 1.0,
        "fromUnit": "kg",
        "toUnit": "g",
        "convertedQty": 1000.0,
    }


def test_get_ingredient_convert_same_family_volume(client):
    client.post("/ingredient", json={"name": "milk"})
    response = client.get(
        "/ingredient/1/convert", params={"qty": 1, "from_unit": "gal", "to_unit": "cup"}
    )
    assert response.status_code == 200
    # 3785.41 / 236.588 is ~16.000008, not exactly 16, per the module's factors.
    assert response.json()["convertedQty"] == pytest.approx(16.0, rel=1e-4)


def test_get_ingredient_convert_same_unit_passthrough(client):
    client.post("/ingredient", json={"name": "flour"})
    response = client.get(
        "/ingredient/1/convert", params={"qty": 2.5, "from_unit": "g", "to_unit": "g"}
    )
    assert response.status_code == 200
    assert response.json()["convertedQty"] == 2.5


def test_get_ingredient_convert_cross_family_via_density(client):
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
    response = client.get(
        "/ingredient/1/convert", params={"qty": 2, "from_unit": "tbsp", "to_unit": "g"}
    )
    assert response.status_code == 200
    # density is 14.125 g/tbsp, so 2 tbsp -> 2 * 14.125 g.
    assert response.json()["convertedQty"] == pytest.approx(28.25)


def test_get_ingredient_convert_missing_density_returns_400(client):
    client.post(
        "/ingredient",
        json={"name": "butter", "massUnit": "g", "volumeUnit": "tbsp"},
    )
    response = client.get(
        "/ingredient/1/convert", params={"qty": 100, "from_unit": "g", "to_unit": "mL"}
    )
    assert response.status_code == 400
    assert response.json() == {"detail": "Cross-family conversion requires ingredient density"}


def test_get_ingredient_convert_missing_density_mass_unit_returns_400(client):
    client.post(
        "/ingredient",
        json={"name": "butter", "density": 14.125, "volumeUnit": "tbsp"},
    )
    response = client.get(
        "/ingredient/1/convert", params={"qty": 100, "from_unit": "g", "to_unit": "mL"}
    )
    assert response.status_code == 400
    assert response.json() == {"detail": "Cross-family conversion requires ingredient massUnit"}


def test_get_ingredient_convert_missing_density_volume_unit_returns_400(client):
    client.post(
        "/ingredient",
        json={"name": "butter", "density": 14.125, "massUnit": "g"},
    )
    response = client.get(
        "/ingredient/1/convert", params={"qty": 100, "from_unit": "g", "to_unit": "mL"}
    )
    assert response.status_code == 400
    assert response.json() == {"detail": "Cross-family conversion requires ingredient volumeUnit"}


def test_get_ingredient_convert_unrecognized_from_unit_returns_400(client):
    client.post("/ingredient", json={"name": "flour"})
    response = client.get(
        "/ingredient/1/convert", params={"qty": 1, "from_unit": "bogus", "to_unit": "g"}
    )
    assert response.status_code == 400
    assert response.json() == {"detail": "'bogus' is not a recognized mass, volume or count unit"}


def test_get_ingredient_convert_unrecognized_to_unit_returns_400(client):
    client.post("/ingredient", json={"name": "flour"})
    response = client.get(
        "/ingredient/1/convert", params={"qty": 1, "from_unit": "g", "to_unit": "bogus"}
    )
    assert response.status_code == 400
    assert response.json() == {"detail": "'bogus' is not a recognized mass, volume or count unit"}


def test_get_ingredient_convert_missing_ingredient_returns_404(client):
    response = client.get(
        "/ingredient/999/convert", params={"qty": 1, "from_unit": "kg", "to_unit": "g"}
    )
    assert response.status_code == 404
    assert response.json() == {"detail": "Ingredient not found."}


def test_get_ingredient_convert_unrecognized_equal_units_returns_400(client):
    client.post("/ingredient", json={"name": "flour"})
    response = client.get(
        "/ingredient/1/convert", params={"qty": 1, "from_unit": "bogus", "to_unit": "bogus"}
    )
    assert response.status_code == 400
    assert response.json() == {"detail": "'bogus' is not a recognized mass, volume or count unit"}


def test_get_ingredient_convert_non_positive_density_returns_400(client):
    client.post(
        "/ingredient",
        json={"name": "butter", "density": 0, "massUnit": "g", "volumeUnit": "tbsp"},
    )
    response = client.get(
        "/ingredient/1/convert", params={"qty": 100, "from_unit": "g", "to_unit": "mL"}
    )
    assert response.status_code == 400
    assert response.json() == {"detail": "Ingredient density must be positive, got 0.0"}


def test_get_ingredient_convert_negative_qty_returns_400(client):
    client.post("/ingredient", json={"name": "flour"})
    response = client.get(
        "/ingredient/1/convert", params={"qty": -1, "from_unit": "kg", "to_unit": "g"}
    )
    assert response.status_code == 400
    assert response.json() == {"detail": "qty must be non-negative, got -1.0"}


def test_get_ingredient_convert_zero_qty_succeeds(client):
    client.post("/ingredient", json={"name": "flour"})
    response = client.get(
        "/ingredient/1/convert", params={"qty": 0, "from_unit": "kg", "to_unit": "g"}
    )
    assert response.status_code == 200
    assert response.json()["convertedQty"] == 0.0


def test_get_ingredient_convert_result_overflow_returns_400(client):
    # Mirrors test_convert_quantity_same_family_result_overflow_raises at the
    # HTTP layer: qty is finite and individually valid, but multiplying by the
    # kg->g factor overflows the float range. The router must map the service's
    # result-finiteness ValueError to a 400 with the pass-through detail, never
    # a 500 or a non-finite JSON body.
    client.post("/ingredient", json={"name": "flour"})
    response = client.get(
        "/ingredient/1/convert", params={"qty": 1e308, "from_unit": "kg", "to_unit": "g"}
    )
    assert response.status_code == 400
    assert response.json() == {"detail": "Conversion result is out of usable range"}


# F31 Step 4: Ingredient.volumeUnit may hold `ea`, so a density is mass per each (egg 50 g/ea).
EGG_PAYLOAD = {"name": "egg", "density": 50, "massUnit": "g", "volumeUnit": "ea"}


def test_post_ingredient_with_per_each_density(client):
    response = client.post("/ingredient", json=EGG_PAYLOAD)
    assert response.status_code == 200
    assert response.json()["volumeUnit"] == "ea"
    ingredient_id = response.json()["id"]
    read_response = client.get(f"/ingredient/{ingredient_id}")
    assert read_response.status_code == 200
    assert read_response.json()["volumeUnit"] == "ea"


def test_put_ingredient_volume_unit_to_each(client):
    ingredient_id = client.post("/ingredient", json={"name": "egg", "density": 50, "massUnit": "g"}).json()["id"]
    response = client.put(f"/ingredient/{ingredient_id}", json={"volumeUnit": "ea"})
    assert response.status_code == 200
    assert response.json()["volumeUnit"] == "ea"


def test_post_ingredient_volume_unit_x_returns_422(client):
    # DD-9: `x` is a conversion-only alias; the column stores only `ea`.
    response = client.post("/ingredient", json={**EGG_PAYLOAD, "volumeUnit": "x"})
    assert response.status_code == 422


def test_put_ingredient_volume_unit_x_returns_422(client):
    ingredient_id = client.post("/ingredient", json={"name": "egg"}).json()["id"]
    response = client.put(f"/ingredient/{ingredient_id}", json={"volumeUnit": "x"})
    assert response.status_code == 422


def test_get_ingredient_convert_reads_volume_density_from_db(client, session):
    ingredient_id = client.post(
        "/ingredient",
        json={"name": "butter", "density": 14.125, "massUnit": "g", "volumeUnit": "tbsp"},
    ).json()["id"]
    # Expire so the next read goes through the column type (plain strings for multi-class enums).
    session.expire_all()
    response = client.get(
        f"/ingredient/{ingredient_id}/convert", params={"qty": 2, "from_unit": "tbsp", "to_unit": "g"}
    )
    assert response.status_code == 200
    assert response.json()["convertedQty"] == pytest.approx(28.25)


def test_get_ingredient_convert_reads_per_each_density_from_db(client, session):
    ingredient_id = client.post("/ingredient", json=EGG_PAYLOAD).json()["id"]
    session.expire_all()
    response = client.get(
        f"/ingredient/{ingredient_id}/convert", params={"qty": 3, "from_unit": "x", "to_unit": "g"}
    )
    assert response.status_code == 200
    assert response.json()["convertedQty"] == pytest.approx(150)
    assert response.json()["fromUnit"] == "x"


def test_get_ingredient_convert_each_to_volume_returns_400(client):
    ingredient_id = client.post("/ingredient", json=EGG_PAYLOAD).json()["id"]
    response = client.get(
        f"/ingredient/{ingredient_id}/convert", params={"qty": 1, "from_unit": "ea", "to_unit": "cup"}
    )
    assert response.status_code == 400
    assert response.json() == {
        "detail": "Cannot convert x to cup: Count units (x) do not convert to volume units"
    }
