"""POST /recipe with substitutes nested in each `recipeIngredients` entry (F8 DD-11).

Substitutes travel with the recipe like its base ingredient lines and are saved in the same
transaction; any failure writes nothing. GET /recipe/{id} and the POST response stay unchanged:
substitutes are read through the line's GET substitutes route.
"""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from models.recipe import Recipe
from models.recipe_ingredient import RecipeIngredientLink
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


def _post_recipe(
    client: TestClient, recipe_kind_id: int, recipe_ingredients: list[dict[str, Any]]
) -> Any:
    return client.post(
        "/recipe",
        json={
            "title": "Cake",
            "recipe_kind_id": recipe_kind_id,
            "recipeIngredients": recipe_ingredients,
        },
    )


def _line_substitutes(client: TestClient, recipe_id: int, line_id: int) -> list[dict[str, Any]]:
    response = client.get(f"/recipe/{recipe_id}/ingredient-line/{line_id}/substitutes/")
    assert response.status_code == 200
    return response.json()


def _assert_nothing_written(session: Session) -> None:
    assert session.exec(select(Recipe)).all() == []
    assert session.exec(select(RecipeIngredientLink)).all() == []
    assert session.exec(select(RecipeIngredientSubstitute)).all() == []


def test_post_recipe_stores_nested_substitutes_with_amounts(
    client: TestClient, recipe_kind_id: int
) -> None:
    butter_id = _create_ingredient(client, "butter")
    oil_id = _create_ingredient(client, "oil")
    margarine_id = _create_ingredient(client, "margarine")
    response = _post_recipe(
        client,
        recipe_kind_id,
        [
            {
                "ingredient_id": butter_id,
                "order": 0,
                "qty": 1,
                "unit": "cup",
                "substitutes": [
                    {"substitute_id": oil_id, "qty": 180, "unit": "g"},
                    {"substitute_id": margarine_id},
                ],
            }
        ],
    )
    assert response.status_code == 200
    body = response.json()
    (line,) = body["recipeIngredients"]

    listed = _line_substitutes(client, body["id"], line["id"])
    assert [(row["ingredient"]["id"], row["qty"], row["unit"]) for row in listed] == [
        (oil_id, 180, "g"),
        (margarine_id, None, None),
    ]


def test_post_recipe_response_carries_each_lines_substitutes(
    client: TestClient, recipe_kind_id: int
) -> None:
    butter_id = _create_ingredient(client, "butter")
    oil_id = _create_ingredient(client, "oil")
    response = _post_recipe(
        client,
        recipe_kind_id,
        [
            {
                "ingredient_id": butter_id,
                "order": 0,
                "substitutes": [{"substitute_id": oil_id, "qty": 3, "unit": "tbsp"}],
            },
            {"ingredient_id": oil_id, "order": 1},
        ],
    )
    assert response.status_code == 200
    body = response.json()
    substitutes = [
        [(sub["ingredient"]["name"], sub["qty"], sub["unit"]) for sub in line["substitutes"]]
        for line in body["recipeIngredients"]
    ]
    assert substitutes == [[("oil", 3, "tbsp")], []]
    assert "substitutes" not in body

    read_back = client.get(f"/recipe/{body['id']}")
    assert read_back.status_code == 200
    assert read_back.json() == body


def test_post_recipe_without_substitutes_stores_none(
    client: TestClient, recipe_kind_id: int, session: Session
) -> None:
    butter_id = _create_ingredient(client, "butter")
    response = _post_recipe(client, recipe_kind_id, [{"ingredient_id": butter_id, "order": 0}])
    assert response.status_code == 200
    (line,) = response.json()["recipeIngredients"]
    assert _line_substitutes(client, response.json()["id"], line["id"]) == []
    assert session.exec(select(RecipeIngredientSubstitute)).all() == []


def test_post_recipe_same_substitute_on_two_lines_allowed(
    client: TestClient, recipe_kind_id: int
) -> None:
    butter_id = _create_ingredient(client, "butter")
    lard_id = _create_ingredient(client, "lard")
    oil_id = _create_ingredient(client, "oil")
    response = _post_recipe(
        client,
        recipe_kind_id,
        [
            {"ingredient_id": butter_id, "order": 0, "substitutes": [{"substitute_id": oil_id}]},
            {"ingredient_id": lard_id, "order": 1, "substitutes": [{"substitute_id": oil_id}]},
        ],
    )
    assert response.status_code == 200
    body = response.json()
    for line in body["recipeIngredients"]:
        listed = _line_substitutes(client, body["id"], line["id"])
        assert [row["ingredient"]["id"] for row in listed] == [oil_id]


def test_post_recipe_self_substitute_422_writes_nothing(
    client: TestClient, recipe_kind_id: int, session: Session
) -> None:
    butter_id = _create_ingredient(client, "butter")
    response = _post_recipe(
        client,
        recipe_kind_id,
        [{"ingredient_id": butter_id, "order": 0, "substitutes": [{"substitute_id": butter_id}]}],
    )
    assert response.status_code == 422
    assert response.json() == {"detail": "An ingredient cannot substitute for itself."}
    _assert_nothing_written(session)


def test_post_recipe_another_lines_ingredient_as_substitute_allowed(
    client: TestClient, recipe_kind_id: int
) -> None:
    """The self check compares with the entry's own ingredient only, not every line's."""
    butter_id = _create_ingredient(client, "butter")
    oil_id = _create_ingredient(client, "oil")
    response = _post_recipe(
        client,
        recipe_kind_id,
        [
            {"ingredient_id": butter_id, "order": 0, "substitutes": [{"substitute_id": oil_id}]},
            {"ingredient_id": oil_id, "order": 1},
        ],
    )
    assert response.status_code == 200


def test_post_recipe_duplicate_substitute_within_line_422_writes_nothing(
    client: TestClient, recipe_kind_id: int, session: Session
) -> None:
    butter_id = _create_ingredient(client, "butter")
    oil_id = _create_ingredient(client, "oil")
    response = _post_recipe(
        client,
        recipe_kind_id,
        [
            {
                "ingredient_id": butter_id,
                "order": 0,
                "substitutes": [
                    {"substitute_id": oil_id, "qty": 180, "unit": "g"},
                    {"substitute_id": oil_id},
                ],
            }
        ],
    )
    assert response.status_code == 422
    assert response.json() == {"detail": "Duplicate substitute for one ingredient line."}
    _assert_nothing_written(session)


def test_post_recipe_unknown_substitute_409_writes_nothing(
    client: TestClient, recipe_kind_id: int, session: Session
) -> None:
    """Mirrors POST /recipe's unknown-ingredient error (an FK violation at flush)."""
    butter_id = _create_ingredient(client, "butter")
    response = _post_recipe(
        client,
        recipe_kind_id,
        [{"ingredient_id": butter_id, "order": 0, "substitutes": [{"substitute_id": 999}]}],
    )
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced recipe kind or ingredient does not exist."}
    _assert_nothing_written(session)


def test_post_recipe_non_integer_substitute_id_422_writes_nothing(
    client: TestClient, recipe_kind_id: int, session: Session
) -> None:
    butter_id = _create_ingredient(client, "butter")
    response = _post_recipe(
        client,
        recipe_kind_id,
        [{"ingredient_id": butter_id, "order": 0, "substitutes": [{"substitute_id": "oil"}]}],
    )
    assert response.status_code == 422
    _assert_nothing_written(session)
