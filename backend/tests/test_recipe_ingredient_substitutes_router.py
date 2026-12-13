import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from models.recipe_ingredient_substitute import RecipeIngredientSubstitute


@pytest.fixture(name="recipe_kind_id")
def recipe_kind_id_fixture(client: TestClient) -> int:
    response = client.post("/recipe_kind", json={"name": "Baking", "color": "#3b82f6"})
    assert response.status_code == 200
    return response.json()["id"]


def _create_ingredient(client: TestClient, name: str) -> int:
    response = client.post("/ingredient", json={"name": name})
    assert response.status_code == 200
    return response.json()["id"]


def _create_recipe(
    client: TestClient, recipe_kind_id: int, title: str, ingredient_ids: list[int]
) -> tuple[int, list[int]]:
    """POST a recipe with one line per ingredient id; return (recipe_id, line ids in order)."""
    response = client.post(
        "/recipe",
        json={
            "title": title,
            "recipe_kind_id": recipe_kind_id,
            "recipeIngredients": [
                {"ingredient_id": ingredient_id, "order": position}
                for position, ingredient_id in enumerate(ingredient_ids)
            ],
        },
    )
    assert response.status_code == 200
    body = response.json()
    return body["id"], [line["id"] for line in body["recipeIngredients"]]


def _substitutes_url(recipe_id: int, line_id: int) -> str:
    return f"/recipe/{recipe_id}/ingredient-line/{line_id}/substitutes/"


def _substitute_url(recipe_id: int, line_id: int, substitute_id: int) -> str:
    return f"/recipe/{recipe_id}/ingredient-line/{line_id}/substitute/{substitute_id}"


def _listed_ids(client: TestClient, recipe_id: int, line_id: int) -> list[int]:
    response = client.get(_substitutes_url(recipe_id, line_id))
    assert response.status_code == 200
    return [row["ingredient"]["id"] for row in response.json()]


def test_list_substitutes_empty(client: TestClient, recipe_kind_id: int) -> None:
    oil_id = _create_ingredient(client, "oil")
    recipe_id, (line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [oil_id])
    response = client.get(_substitutes_url(recipe_id, line_id))
    assert response.status_code == 200
    assert response.json() == []


def test_list_substitutes_unknown_recipe_404(client: TestClient) -> None:
    response = client.get(_substitutes_url(999, 1))
    assert response.status_code == 404
    assert response.json() == {"detail": "Recipe not found."}


def test_list_substitutes_unknown_line_404(client: TestClient, recipe_kind_id: int) -> None:
    oil_id = _create_ingredient(client, "oil")
    recipe_id, _line_ids = _create_recipe(client, recipe_kind_id, "Cake", [oil_id])
    response = client.get(_substitutes_url(recipe_id, 999))
    assert response.status_code == 404
    assert response.json() == {"detail": "Recipe ingredient not found."}


def test_list_substitutes_line_from_another_recipe_404(
    client: TestClient, recipe_kind_id: int
) -> None:
    oil_id = _create_ingredient(client, "oil")
    cake_id, _cake_lines = _create_recipe(client, recipe_kind_id, "Cake", [oil_id])
    _bread_id, (bread_line_id,) = _create_recipe(client, recipe_kind_id, "Bread", [oil_id])
    response = client.get(_substitutes_url(cake_id, bread_line_id))
    assert response.status_code == 404
    assert response.json() == {"detail": "Recipe ingredient not found."}


def test_add_substitute_returns_link(client: TestClient, recipe_kind_id: int) -> None:
    oil_id = _create_ingredient(client, "oil")
    butter_id = _create_ingredient(client, "butter")
    recipe_id, (line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [oil_id])
    response = client.post(_substitute_url(recipe_id, line_id, butter_id))
    assert response.status_code == 200
    assert response.json() == {
        "recipe_ingredient_id": line_id,
        "substitute_id": butter_id,
        "qty": None,
        "unit": None,
    }


def test_add_substitute_with_amount_returns_amount(
    client: TestClient, recipe_kind_id: int
) -> None:
    """"3/4 cup oil" for "1 cup butter": the substitute carries its own amount."""
    butter_id = _create_ingredient(client, "butter")
    oil_id = _create_ingredient(client, "oil")
    recipe_id, (line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [butter_id])
    response = client.post(
        _substitute_url(recipe_id, line_id, oil_id), json={"qty": 0.75, "unit": "cup"}
    )
    assert response.status_code == 200
    assert response.json() == {
        "recipe_ingredient_id": line_id,
        "substitute_id": oil_id,
        "qty": 0.75,
        "unit": "cup",
    }


def test_add_substitute_with_empty_body_stores_null_amount(
    client: TestClient, recipe_kind_id: int
) -> None:
    butter_id = _create_ingredient(client, "butter")
    oil_id = _create_ingredient(client, "oil")
    recipe_id, (line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [butter_id])
    response = client.post(_substitute_url(recipe_id, line_id, oil_id), json={})
    assert response.status_code == 200
    assert response.json()["qty"] is None
    assert response.json()["unit"] is None


@pytest.mark.parametrize(
    ("raw_body", "expected_qty", "expected_unit"),
    [
        ("null", None, None),
        ('{"qty": 2}', 2, None),
        ('{"unit": "cup"}', None, "cup"),
        ('{"qty": null, "unit": null}', None, None),
    ],
    ids=["null-body", "qty-only", "unit-only", "explicit-nulls"],
)
def test_add_substitute_with_partial_or_null_body_stores_given_values(
    client: TestClient,
    recipe_kind_id: int,
    raw_body: str,
    expected_qty: float | None,
    expected_unit: str | None,
) -> None:
    butter_id = _create_ingredient(client, "butter")
    oil_id = _create_ingredient(client, "oil")
    recipe_id, (line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [butter_id])
    response = client.post(
        _substitute_url(recipe_id, line_id, oil_id),
        content=raw_body,
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 200
    assert response.json() == {
        "recipe_ingredient_id": line_id,
        "substitute_id": oil_id,
        "qty": expected_qty,
        "unit": expected_unit,
    }
    (listed,) = client.get(_substitutes_url(recipe_id, line_id)).json()
    assert (listed["qty"], listed["unit"]) == (expected_qty, expected_unit)


@pytest.mark.parametrize(
    "body",
    [{"qty": "lots", "unit": "cup"}, {"qty": 1, "unit": 5}],
    ids=["non-numeric-qty", "non-string-unit"],
)
def test_add_substitute_with_wrongly_typed_amount_422(
    client: TestClient, recipe_kind_id: int, body: dict[str, object]
) -> None:
    """The body mirrors a recipe line's qty/unit types (float | None, str | None) and nothing
    more; a non-numeric qty or a non-string unit fails FastAPI's body validation."""
    butter_id = _create_ingredient(client, "butter")
    oil_id = _create_ingredient(client, "oil")
    recipe_id, (line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [butter_id])
    response = client.post(_substitute_url(recipe_id, line_id, oil_id), json=body)
    assert response.status_code == 422
    assert _listed_ids(client, recipe_id, line_id) == []


def test_list_returns_substitute_ingredients_in_id_order(
    client: TestClient, recipe_kind_id: int
) -> None:
    oil_id = _create_ingredient(client, "oil")
    butter_id = _create_ingredient(client, "butter")
    margarine_id = _create_ingredient(client, "margarine")
    recipe_id, (line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [oil_id])
    margarine_response = client.post(
        _substitute_url(recipe_id, line_id, margarine_id), json={"qty": 2, "unit": "tbsp"}
    )
    assert margarine_response.status_code == 200
    assert client.post(_substitute_url(recipe_id, line_id, butter_id)).status_code == 200

    response = client.get(_substitutes_url(recipe_id, line_id))
    assert response.status_code == 200
    body = response.json()
    assert [row["ingredient"]["id"] for row in body] == [butter_id, margarine_id]
    assert set(body[0].keys()) == {"ingredient", "qty", "unit"}
    assert body[0]["ingredient"]["name"] == "butter"
    assert set(body[0]["ingredient"].keys()) == {
        "id", "name", "qualifiers", "density", "massUnit", "volumeUnit"
    }
    assert (body[0]["qty"], body[0]["unit"]) == (None, None)
    assert (body[1]["qty"], body[1]["unit"]) == (2, "tbsp")


def test_same_ingredient_in_two_recipes_keeps_separate_lists(
    client: TestClient, recipe_kind_id: int
) -> None:
    """The point of the per-recipe design: butter may stand in for oil in one recipe only."""
    oil_id = _create_ingredient(client, "oil")
    butter_id = _create_ingredient(client, "butter")
    applesauce_id = _create_ingredient(client, "applesauce")
    cake_id, (cake_line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [oil_id])
    stir_fry_id, (stir_fry_line_id,) = _create_recipe(client, recipe_kind_id, "Stir fry", [oil_id])
    assert client.post(_substitute_url(cake_id, cake_line_id, butter_id)).status_code == 200
    assert client.post(_substitute_url(cake_id, cake_line_id, applesauce_id)).status_code == 200

    assert _listed_ids(client, cake_id, cake_line_id) == [butter_id, applesauce_id]
    assert _listed_ids(client, stir_fry_id, stir_fry_line_id) == []


def test_same_ingredient_on_two_lines_of_one_recipe_keeps_separate_lists(
    client: TestClient, recipe_kind_id: int
) -> None:
    """RecipeIngredientLink is unique on (recipe_id, ingredient_id, order), so one recipe may
    list the same ingredient on two lines; each line has its own substitutes."""
    sugar_id = _create_ingredient(client, "sugar")
    honey_id = _create_ingredient(client, "honey")
    recipe_id, (dough_line_id, glaze_line_id) = _create_recipe(
        client, recipe_kind_id, "Buns", [sugar_id, sugar_id]
    )
    assert client.post(_substitute_url(recipe_id, glaze_line_id, honey_id)).status_code == 200

    assert _listed_ids(client, recipe_id, dough_line_id) == []
    assert _listed_ids(client, recipe_id, glaze_line_id) == [honey_id]


def test_add_self_substitute_422(client: TestClient, recipe_kind_id: int) -> None:
    oil_id = _create_ingredient(client, "oil")
    recipe_id, (line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [oil_id])
    response = client.post(_substitute_url(recipe_id, line_id, oil_id))
    assert response.status_code == 422
    assert response.json() == {"detail": "An ingredient cannot substitute for itself."}
    assert _listed_ids(client, recipe_id, line_id) == []


def test_add_another_lines_ingredient_as_substitute_allowed(
    client: TestClient, recipe_kind_id: int
) -> None:
    """The self check compares with this line's ingredient only, not every line of the recipe."""
    oil_id = _create_ingredient(client, "oil")
    flour_id = _create_ingredient(client, "flour")
    recipe_id, (oil_line_id, _flour_line_id) = _create_recipe(
        client, recipe_kind_id, "Cake", [oil_id, flour_id]
    )
    response = client.post(_substitute_url(recipe_id, oil_line_id, flour_id))
    assert response.status_code == 200
    assert response.json() == {
        "recipe_ingredient_id": oil_line_id,
        "substitute_id": flour_id,
        "qty": None,
        "unit": None,
    }
    assert _listed_ids(client, recipe_id, oil_line_id) == [flour_id]


def test_add_substitute_unknown_recipe_404(client: TestClient) -> None:
    butter_id = _create_ingredient(client, "butter")
    response = client.post(_substitute_url(999, 1, butter_id))
    assert response.status_code == 404
    assert response.json() == {"detail": "Recipe not found."}


def test_add_substitute_line_from_another_recipe_404(
    client: TestClient, recipe_kind_id: int
) -> None:
    oil_id = _create_ingredient(client, "oil")
    butter_id = _create_ingredient(client, "butter")
    cake_id, _cake_lines = _create_recipe(client, recipe_kind_id, "Cake", [oil_id])
    _bread_id, (bread_line_id,) = _create_recipe(client, recipe_kind_id, "Bread", [oil_id])
    response = client.post(_substitute_url(cake_id, bread_line_id, butter_id))
    assert response.status_code == 404
    assert response.json() == {"detail": "Recipe ingredient not found."}


def test_add_duplicate_substitute_409(client: TestClient, recipe_kind_id: int) -> None:
    oil_id = _create_ingredient(client, "oil")
    butter_id = _create_ingredient(client, "butter")
    recipe_id, (line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [oil_id])
    assert client.post(_substitute_url(recipe_id, line_id, butter_id)).status_code == 200
    response = client.post(_substitute_url(recipe_id, line_id, butter_id))
    assert response.status_code == 409
    assert response.json() == {"detail": "Ingredient substitute already exists."}


def test_add_unknown_substitute_409(client: TestClient, recipe_kind_id: int) -> None:
    oil_id = _create_ingredient(client, "oil")
    recipe_id, (line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [oil_id])
    response = client.post(_substitute_url(recipe_id, line_id, 999))
    assert response.status_code == 409
    assert response.json() == {"detail": "Substitute ingredient does not exist."}
    assert _listed_ids(client, recipe_id, line_id) == []


def test_add_substitute_integrity_race_maps_unique_to_409(
    client: TestClient,
    session: Session,
    recipe_kind_id: int,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Simulates a concurrent duplicate that the pre-check misses: the PK violation from the
    INSERT itself must still map to 409."""
    monkeypatch.setattr("routers.recipes._line_substitute_exists", lambda *args: False)
    oil_id = _create_ingredient(client, "oil")
    butter_id = _create_ingredient(client, "butter")
    recipe_id, (line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [oil_id])
    first_response = client.post(_substitute_url(recipe_id, line_id, butter_id))
    assert first_response.status_code == 200
    assert first_response.json() == {
        "recipe_ingredient_id": line_id,
        "substitute_id": butter_id,
        "qty": None,
        "unit": None,
    }
    # No persistent instance stays in the identity map, so the second INSERT reaches SQLite.
    session.expunge_all()
    second_response = client.post(_substitute_url(recipe_id, line_id, butter_id))
    assert second_response.status_code == 409
    assert second_response.json() == {"detail": "Ingredient substitute already exists."}


def test_add_substitute_non_integer_path_id_422(client: TestClient) -> None:
    assert client.post("/recipe/abc/ingredient-line/1/substitute/1").status_code == 422
    assert client.post("/recipe/1/ingredient-line/abc/substitute/1").status_code == 422
    assert client.post("/recipe/1/ingredient-line/1/substitute/abc").status_code == 422


def test_remove_substitute_returns_link(client: TestClient, recipe_kind_id: int) -> None:
    oil_id = _create_ingredient(client, "oil")
    butter_id = _create_ingredient(client, "butter")
    recipe_id, (line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [oil_id])
    add_response = client.post(
        _substitute_url(recipe_id, line_id, butter_id), json={"qty": 0.5, "unit": "cup"}
    )
    assert add_response.status_code == 200
    response = client.delete(_substitute_url(recipe_id, line_id, butter_id))
    assert response.status_code == 200
    assert response.json() == {
        "recipe_ingredient_id": line_id,
        "substitute_id": butter_id,
        "qty": 0.5,
        "unit": "cup",
    }
    assert _listed_ids(client, recipe_id, line_id) == []


def test_change_amount_by_delete_then_re_add(client: TestClient, recipe_kind_id: int) -> None:
    """There is no PUT: changing a substitute's amount is DELETE, then POST with the new one."""
    butter_id = _create_ingredient(client, "butter")
    oil_id = _create_ingredient(client, "oil")
    recipe_id, (line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [butter_id])
    url = _substitute_url(recipe_id, line_id, oil_id)
    assert client.post(url, json={"qty": 1, "unit": "cup"}).status_code == 200
    assert client.delete(url).status_code == 200
    assert client.post(url, json={"qty": 0.75, "unit": "cup"}).status_code == 200

    body = client.get(_substitutes_url(recipe_id, line_id)).json()
    assert [(row["ingredient"]["id"], row["qty"], row["unit"]) for row in body] == [
        (oil_id, 0.75, "cup")
    ]


def test_remove_missing_substitute_404(client: TestClient, recipe_kind_id: int) -> None:
    oil_id = _create_ingredient(client, "oil")
    butter_id = _create_ingredient(client, "butter")
    recipe_id, (line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [oil_id])
    response = client.delete(_substitute_url(recipe_id, line_id, butter_id))
    assert response.status_code == 404
    assert response.json() == {"detail": "Ingredient substitute not found."}


def test_remove_substitute_line_from_another_recipe_404(
    client: TestClient, recipe_kind_id: int
) -> None:
    oil_id = _create_ingredient(client, "oil")
    butter_id = _create_ingredient(client, "butter")
    cake_id, _cake_lines = _create_recipe(client, recipe_kind_id, "Cake", [oil_id])
    bread_id, (bread_line_id,) = _create_recipe(client, recipe_kind_id, "Bread", [oil_id])
    assert client.post(_substitute_url(bread_id, bread_line_id, butter_id)).status_code == 200
    response = client.delete(_substitute_url(cake_id, bread_line_id, butter_id))
    assert response.status_code == 404
    assert response.json() == {"detail": "Recipe ingredient not found."}
    assert _listed_ids(client, bread_id, bread_line_id) == [butter_id]


def _stored_pairs(session: Session) -> list[tuple[int, int]]:
    session.expire_all()
    return sorted(
        (link.recipe_ingredient_id, link.substitute_id)
        for link in session.exec(select(RecipeIngredientSubstitute)).all()
    )


def test_deleting_recipe_removes_its_lines_substitutes(
    client: TestClient, session: Session, recipe_kind_id: int
) -> None:
    oil_id = _create_ingredient(client, "oil")
    butter_id = _create_ingredient(client, "butter")
    cake_id, (cake_line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [oil_id])
    bread_id, (bread_line_id,) = _create_recipe(client, recipe_kind_id, "Bread", [oil_id])
    assert client.post(_substitute_url(cake_id, cake_line_id, butter_id)).status_code == 200
    assert client.post(_substitute_url(bread_id, bread_line_id, butter_id)).status_code == 200

    assert client.delete(f"/recipe/{cake_id}").status_code == 200

    assert _stored_pairs(session) == [(bread_line_id, butter_id)]


def test_deleting_substitute_ingredient_removes_its_rows(
    client: TestClient, session: Session, recipe_kind_id: int
) -> None:
    oil_id = _create_ingredient(client, "oil")
    butter_id = _create_ingredient(client, "butter")
    margarine_id = _create_ingredient(client, "margarine")
    recipe_id, (line_id,) = _create_recipe(client, recipe_kind_id, "Cake", [oil_id])
    assert client.post(_substitute_url(recipe_id, line_id, butter_id)).status_code == 200
    assert client.post(_substitute_url(recipe_id, line_id, margarine_id)).status_code == 200

    assert client.delete(f"/ingredient/{butter_id}").status_code == 200

    assert _stored_pairs(session) == [(line_id, margarine_id)]
    assert _listed_ids(client, recipe_id, line_id) == [margarine_id]
    recipe_response = client.get(f"/recipe/{recipe_id}")
    assert recipe_response.status_code == 200
    recipe_lines = recipe_response.json()["recipeIngredients"]
    assert [line["ingredient"]["id"] for line in recipe_lines] == [oil_id]


def test_deleting_line_ingredient_is_blocked_and_keeps_its_rows(
    client: TestClient, session: Session, recipe_kind_id: int
) -> None:
    oil_id = _create_ingredient(client, "oil")
    flour_id = _create_ingredient(client, "flour")
    butter_id = _create_ingredient(client, "butter")
    almond_flour_id = _create_ingredient(client, "almond flour")
    recipe_id, (oil_line_id, flour_line_id) = _create_recipe(
        client, recipe_kind_id, "Cake", [oil_id, flour_id]
    )
    assert client.post(_substitute_url(recipe_id, oil_line_id, butter_id)).status_code == 200
    assert client.post(_substitute_url(recipe_id, flour_line_id, almond_flour_id)).status_code == 200

    assert client.delete(f"/ingredient/{oil_id}").status_code == 409

    assert _stored_pairs(session) == sorted(
        [(oil_line_id, butter_id), (flour_line_id, almond_flour_id)]
    )
