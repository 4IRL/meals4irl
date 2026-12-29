# Conftest calls enable_sqlite_foreign_keys(engine) on the in-memory test engine,
# so FK enforcement is active for this suite. Tests cover both what Pydantic
# catches (missing required FK field) and what the FK-enforcing DB catches
# (orphan recipe_kind_id at INSERT/UPDATE → IntegrityError → 409).

import pytest
from sqlmodel import select

from models.recipe import Recipe
from models.recipe_ingredient import RecipeIngredientLink
from models.recipe_instruction import RecipeInstruction
from models.recipe_kind import RecipeKind


def _seed_recipe_kind(client):
    client.post("/recipe_kind", json={"name": "Dairy", "color": "#3b82f6"})


@pytest.fixture(name="seeded_kind_and_flour")
def seeded_kind_and_flour_fixture(client):
    # Shared setup for the nested-payload tests: RecipeKind id 1 ("Dairy") and
    # Ingredient id 1 ("flour", qualifiers ["all-purpose"]).
    _seed_recipe_kind(client)
    client.post("/ingredient", json={"name": "flour", "qualifiers": ["all-purpose"]})


def test_get_recipes_empty_returns_empty_list(client):
    response = client.get("/recipes/")
    assert response.status_code == 200
    assert response.json() == []


def test_post_recipe_creates_with_seeded_recipe_kind(client):
    _seed_recipe_kind(client)
    response = client.post(
        "/recipe", json={"title": "Pancakes", "recipe_kind_id": 1}
    )
    assert response.status_code == 200
    assert response.json() == {
        "id": 1,
        "title": "Pancakes",
        "lastAssigned": None,
        "notes": None,
        "recipe_kind_id": 1,
        "abbreviation": None,
        "recipeIngredients": [],
        "instructions": [],
    }


def test_post_recipe_missing_recipe_kind_id_returns_422(client):
    response = client.post("/recipe", json={"title": "Pancakes"})
    assert response.status_code == 422


def test_post_recipe_missing_title_returns_422(client):
    response = client.post("/recipe", json={"recipe_kind_id": 1})
    assert response.status_code == 422


def test_post_recipe_with_all_fields_creates(client):
    _seed_recipe_kind(client)
    response = client.post(
        "/recipe",
        json={
            "title": "Pancakes",
            "lastAssigned": "2026-05-14",
            "notes": "Tasty",
            "recipe_kind_id": 1,
        },
    )
    assert response.status_code == 200
    assert response.json() == {
        "id": 1,
        "title": "Pancakes",
        "lastAssigned": "2026-05-14",
        "notes": "Tasty",
        "recipe_kind_id": 1,
        "abbreviation": None,
        "recipeIngredients": [],
        "instructions": [],
    }


def test_get_recipe_by_id_returns_full_shape(client):
    _seed_recipe_kind(client)
    client.post(
        "/recipe",
        json={
            "title": "Pancakes",
            "lastAssigned": "2026-05-14",
            "notes": "Tasty",
            "recipe_kind_id": 1,
        },
    )
    response = client.get("/recipe/1")
    assert response.status_code == 200
    assert response.json() == {
        "id": 1,
        "title": "Pancakes",
        "lastAssigned": "2026-05-14",
        "notes": "Tasty",
        "recipe_kind_id": 1,
        "abbreviation": None,
        "recipeIngredients": [],
        "instructions": [],
    }


def test_get_recipe_missing_id_returns_404(client):
    response = client.get("/recipe/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Recipe not found."}


def test_put_recipe_partial_preserves_unspecified_fields(client):
    _seed_recipe_kind(client)
    client.post(
        "/recipe",
        json={"title": "Pancakes", "notes": "A", "recipe_kind_id": 1},
    )
    response = client.put("/recipe/1", json={"title": "Renamed"})
    assert response.status_code == 200
    body = response.json()
    assert body["title"] == "Renamed"
    assert body["notes"] == "A"
    assert body["recipe_kind_id"] == 1
    assert body["recipeIngredients"] == []
    assert body["instructions"] == []


def test_put_recipe_explicit_null_clears_lastAssigned(client):
    _seed_recipe_kind(client)
    client.post(
        "/recipe",
        json={
            "title": "Pancakes",
            "lastAssigned": "2026-05-14",
            "recipe_kind_id": 1,
        },
    )
    # exclude_unset=True distinguishes "field absent" from "field set to null";
    # this test confirms an explicit null reaches the setattr loop and clears the field.
    response = client.put("/recipe/1", json={"lastAssigned": None})
    assert response.status_code == 200
    body = response.json()
    assert body["lastAssigned"] is None
    assert body["recipeIngredients"] == []
    assert body["instructions"] == []


def test_put_recipe_missing_id_returns_404(client):
    response = client.put("/recipe/999", json={"title": "x"})
    assert response.status_code == 404
    assert response.json() == {"detail": "Recipe not found."}


def test_delete_recipe_removes(client):
    _seed_recipe_kind(client)
    client.post("/recipe", json={"title": "Pancakes", "recipe_kind_id": 1})
    delete_response = client.delete("/recipe/1")
    assert delete_response.status_code == 200
    assert delete_response.json()["id"] == 1
    get_response = client.get("/recipe/1")
    assert get_response.status_code == 404


def test_delete_recipe_missing_id_returns_404(client):
    response = client.delete("/recipe/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Recipe not found."}


def test_post_recipe_orphan_recipe_kind_id_returns_409(client):
    response = client.post("/recipe", json={"title": "Pancakes", "recipe_kind_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced recipe kind or ingredient does not exist."}


def test_put_recipe_orphan_recipe_kind_id_returns_409(client):
    _seed_recipe_kind(client)
    client.post("/recipe", json={"title": "Pancakes", "recipe_kind_id": 1})
    response = client.put("/recipe/1", json={"recipe_kind_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced recipe kind does not exist."}


def test_delete_recipe_with_referenced_meal_plan_returns_409(client):
    _seed_recipe_kind(client)
    client.post("/recipe", json={"title": "Pancakes", "recipe_kind_id": 1})
    client.post("/user", json={"name": "Alice"})
    client.post(
        "/meal_plan",
        json={"date": "2026-05-14", "mealOfDay": "Breakfast", "user_id": 1, "recipe_id": 1},
    )
    response = client.delete("/recipe/1")
    assert response.status_code == 409
    assert response.json() == {"detail": "Recipe is referenced by another resource."}


def test_get_recipe_canonical_returns_three_headers(client):
    _seed_recipe_kind(client)
    client.post("/recipe", json={"title": "Pancakes", "recipe_kind_id": 1})

    response = client.get("/recipe/1/canonical")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/plain")
    body = response.text
    assert "Notes" in body
    assert "Ingredients" in body
    assert "Instructions" in body
    assert body.index("Notes") < body.index("Ingredients") < body.index("Instructions")


def test_get_recipe_canonical_404_for_missing(client):
    response = client.get("/recipe/999/canonical")
    assert response.status_code == 404
    assert response.json() == {"detail": "Recipe not found."}


def test_get_recipe_canonical_unresolved_ri_id_returns_500(client, session):
    # Seed directly via session so we can construct an invalid RecipeInstruction
    # whose content references a RecipeIngredientLink that does not exist.
    kind = RecipeKind(name="Pareve", color="#ffffff")
    session.add(kind)
    session.commit()
    session.refresh(kind)

    recipe = Recipe(title="Bad ref recipe", recipe_kind_id=kind.id)
    session.add(recipe)
    session.commit()
    session.refresh(recipe)

    instruction = RecipeInstruction(
        recipe_id=recipe.id,
        order=0,
        content=[{"t": "ref", "ri_id": 9999}],
    )
    session.add(instruction)
    session.commit()
    session.refresh(instruction)

    response = client.get(f"/recipe/{recipe.id}/canonical")

    assert response.status_code == 500
    assert "Failed to render canonical recipe" in response.json()["detail"]


def test_get_recipe_canonical_malformed_segment_returns_500(client, session):
    # A stored instruction segment with an unknown discriminator can't be
    # validated against the InstructionSegment union — render raises a
    # pydantic.ValidationError, which the endpoint now catches alongside
    # ValueError and turns into the same generic 500 (not an unhandled crash).
    kind = RecipeKind(name="Pareve", color="#ffffff")
    session.add(kind)
    session.commit()
    session.refresh(kind)

    recipe = Recipe(title="Bad segment recipe", recipe_kind_id=kind.id)
    session.add(recipe)
    session.commit()
    session.refresh(recipe)

    instruction = RecipeInstruction(
        recipe_id=recipe.id,
        order=0,
        content=[{"t": "bogus", "v": "not a real segment kind"}],
    )
    session.add(instruction)
    session.commit()
    session.refresh(instruction)

    response = client.get(f"/recipe/{recipe.id}/canonical")

    assert response.status_code == 500
    assert "Failed to render canonical recipe" in response.json()["detail"]


@pytest.mark.usefixtures("seeded_kind_and_flour")
def test_post_recipe_with_nested_ingredients_and_instructions(client):
    response = client.post(
        "/recipe",
        json={
            "title": "Test",
            "recipe_kind_id": 1,
            "recipeIngredients": [
                {"ingredient_id": 1, "order": 0, "qty": 500, "unit": "g"},
            ],
            "instructions": [
                {"order": 0, "content": [{"t": "text", "v": "Mix."}]},
            ],
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert len(body["recipeIngredients"]) == 1
    assert body["recipeIngredients"][0]["qty"] == 500
    assert body["recipeIngredients"][0]["unit"] == "g"
    assert body["recipeIngredients"][0]["ingredient"]["name"] == "flour"
    assert body["recipeIngredients"][0]["ingredient"]["qualifiers"] == ["all-purpose"]
    assert len(body["instructions"]) == 1
    assert body["instructions"][0]["content"][0]["t"] == "text"
    assert body["instructions"][0]["content"][0]["v"] == "Mix."


@pytest.mark.usefixtures("seeded_kind_and_flour")
def test_post_recipe_nested_orphan_recipe_kind_id_returns_409_and_rolls_back(client):
    # The nested POST shape (recipeIngredients + instructions) must surface a DB
    # IntegrityError as 409 and roll the whole transaction back — no partial
    # Recipe / link / instruction rows may persist. The orphan recipe_kind_id FK
    # violation trips on the first flush, before the ingredient/instruction
    # inserts, so this pins the rollback of the accepted-but-unpersisted payload.
    # (Duplicate-title 409 is covered separately below.)
    response = client.post(
        "/recipe",
        json={
            "title": "Test",
            "recipe_kind_id": 999,  # orphan FK -> IntegrityError -> 409
            "recipeIngredients": [
                {"ingredient_id": 1, "order": 0, "qty": 500, "unit": "g"},
            ],
            "instructions": [
                {
                    "order": 0,
                    "content": [
                        {"t": "text", "v": "Mix "},
                        {"t": "ref", "ingredient_index": 0},
                    ],
                },
            ],
        },
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced recipe kind or ingredient does not exist."}
    # Whole transaction rolled back: no recipe row persisted.
    assert client.get("/recipes/").json() == []


def test_post_recipe_nested_orphan_ingredient_id_rolls_back_flushed_recipe(client, session):
    # Unlike the orphan recipe_kind_id case above, here the Recipe row flushes
    # successfully (the first session.flush()) and the FK violation trips
    # mid-transaction on the junction-row flush, at the second link's INSERT.
    # The 409 rollback must also discard the already-flushed Recipe and the
    # valid first link, leaving no partial rows behind.
    kind = client.post("/recipe_kind", json={"name": "Dairy", "color": "#3b82f6"})
    assert kind.status_code == 200
    ingredient = client.post(
        "/ingredient", json={"name": "flour", "qualifiers": ["all-purpose"]}
    )
    assert ingredient.status_code == 200

    response = client.post(
        "/recipe",
        json={
            "title": "Test",
            "recipe_kind_id": kind.json()["id"],
            "recipeIngredients": [
                {
                    "ingredient_id": ingredient.json()["id"],
                    "order": 0,
                    "qty": 500,
                    "unit": "g",
                },
                {"ingredient_id": 999, "order": 1, "qty": 1, "unit": "tsp"},  # orphan FK
            ],
            "instructions": [
                {"order": 0, "content": [{"t": "text", "v": "Mix."}]},
            ],
        },
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced recipe kind or ingredient does not exist."}
    # Whole transaction rolled back, including the flushed Recipe row and the
    # valid first link.
    assert client.get("/recipes/").json() == []
    assert session.exec(select(RecipeIngredientLink)).all() == []
    assert session.exec(select(RecipeInstruction)).all() == []


@pytest.mark.usefixtures("seeded_kind_and_flour")
def test_post_recipe_duplicate_title_returns_409(client):
    # Recipe.title carries a UNIQUE constraint: a second recipe with an existing
    # title (here the nested-payload one) must be rejected with 409, and the
    # first recipe must remain the only row.
    first = client.post("/recipe", json={"title": "Sourdough", "recipe_kind_id": 1})
    assert first.status_code == 200

    duplicate = client.post(
        "/recipe",
        json={
            "title": "Sourdough",  # collides with the row above
            "recipe_kind_id": 1,
            "recipeIngredients": [
                {"ingredient_id": 1, "order": 0, "qty": 500, "unit": "g"},
            ],
            "instructions": [
                {"order": 0, "content": [{"t": "text", "v": "Mix."}]},
            ],
        },
    )

    assert duplicate.status_code == 409
    assert duplicate.json() == {"detail": "Recipe already exists."}
    # Only the first recipe persisted; the duplicate rolled back.
    recipes = client.get("/recipes/").json()
    assert [r["title"] for r in recipes] == ["Sourdough"]


def test_put_recipe_rename_to_existing_title_returns_409(client):
    # The UNIQUE constraint also guards renames: PUT-ing recipe B's title to
    # match recipe A must 409 rather than silently creating a duplicate.
    _seed_recipe_kind(client)
    client.post("/recipe", json={"title": "Alpha", "recipe_kind_id": 1})
    client.post("/recipe", json={"title": "Beta", "recipe_kind_id": 1})

    response = client.put("/recipe/2", json={"title": "Alpha"})

    assert response.status_code == 409
    assert response.json() == {"detail": "Recipe already exists."}
    # Beta kept its original title (rename rolled back).
    assert client.get("/recipe/2").json()["title"] == "Beta"


@pytest.mark.usefixtures("seeded_kind_and_flour")
def test_post_recipe_duplicate_ingredient_order_returns_generic_409(client):
    # A non-title UNIQUE failure (the junction's uq_recipe_ingredient_order) must
    # not be misreported as a duplicate title.
    response = client.post(
        "/recipe",
        json={
            "title": "Bread",
            "recipe_kind_id": 1,
            "recipeIngredients": [
                {"ingredient_id": 1, "order": 0, "qty": 500, "unit": "g"},
                {"ingredient_id": 1, "order": 0, "qty": 100, "unit": "g"},
            ],
        },
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "The recipe could not be saved. Nothing was changed."}
    assert client.get("/recipes/").json() == []


@pytest.mark.usefixtures("seeded_kind_and_flour")
def test_get_recipe_by_id_hydrates_populated_nested_data(client):
    # POST a recipe with nested ingredients + instructions, then GET it by id and
    # confirm the read path (`_build_recipe_public_full`) re-hydrates the nested
    # `recipeIngredients`/`instructions` from the DB — not just the POST response.
    post_response = client.post(
        "/recipe",
        json={
            "title": "Round-trip",
            "recipe_kind_id": 1,
            "recipeIngredients": [
                {"ingredient_id": 1, "order": 0, "qty": 500, "unit": "g"},
            ],
            "instructions": [
                {
                    "order": 0,
                    "content": [
                        {"t": "text", "v": "Use "},
                        {"t": "ref", "ingredient_index": 0},
                        {"t": "text", "v": "."},
                    ],
                }
            ],
        },
    )
    assert post_response.status_code == 200
    recipe_id = post_response.json()["id"]
    expected_ri_id = post_response.json()["recipeIngredients"][0]["id"]

    get_response = client.get(f"/recipe/{recipe_id}")

    assert get_response.status_code == 200
    body = get_response.json()
    assert len(body["recipeIngredients"]) == 1
    assert body["recipeIngredients"][0]["qty"] == 500
    assert body["recipeIngredients"][0]["unit"] == "g"
    assert body["recipeIngredients"][0]["ingredient"]["name"] == "flour"
    assert body["recipeIngredients"][0]["ingredient"]["qualifiers"] == ["all-purpose"]
    assert len(body["instructions"]) == 1
    content = body["instructions"][0]["content"]
    assert content[0] == {"t": "text", "v": "Use "}
    # The position-based ref persisted as a resolved surrogate ri_id and survives the GET.
    assert content[1]["t"] == "ref"
    assert content[1]["ri_id"] == expected_ri_id
    assert content[2] == {"t": "text", "v": "."}


@pytest.mark.usefixtures("seeded_kind_and_flour")
def test_post_recipe_with_ref_segment_renders_via_canonical(client):
    response = client.post(
        "/recipe",
        json={
            "title": "Ref Test",
            "recipe_kind_id": 1,
            "recipeIngredients": [
                {"ingredient_id": 1, "order": 0, "qty": 500, "unit": "g"},
            ],
            "instructions": [
                {
                    "order": 0,
                    "content": [
                        {"t": "text", "v": "Use "},
                        {"t": "ref", "ingredient_index": 0},
                        {"t": "text", "v": "."},
                    ],
                }
            ],
        },
    )

    assert response.status_code == 200
    body = response.json()
    ri_id = body["recipeIngredients"][0]["id"]
    # Position-based ref must have been resolved server-side to the surrogate id.
    assert body["instructions"][0]["content"][1]["t"] == "ref"
    assert body["instructions"][0]["content"][1]["ri_id"] == ri_id

    recipe_id = body["id"]
    canonical = client.get(f"/recipe/{recipe_id}/canonical")
    assert canonical.status_code == 200
    assert "500g flour, all-purpose" in canonical.text


def test_post_recipe_with_empty_arrays(client):
    _seed_recipe_kind(client)
    response = client.post(
        "/recipe",
        json={
            "title": "X",
            "recipe_kind_id": 1,
            "recipeIngredients": [],
            "instructions": [],
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["recipeIngredients"] == []
    assert body["instructions"] == []


def test_post_recipe_with_malformed_segment_returns_422(client):
    _seed_recipe_kind(client)
    response = client.post(
        "/recipe",
        json={
            "title": "Bad",
            "recipe_kind_id": 1,
            "recipeIngredients": [],
            # Missing required `v` field on a TextSegment.
            "instructions": [{"order": 0, "content": [{"t": "text"}]}],
        },
    )

    assert response.status_code == 422


def test_post_recipe_with_orphan_ingredient_index_returns_422(client):
    _seed_recipe_kind(client)
    client.post("/ingredient", json={"name": "flour"})

    response = client.post(
        "/recipe",
        json={
            "title": "Orphan",
            "recipe_kind_id": 1,
            "recipeIngredients": [
                {"ingredient_id": 1, "order": 0},
            ],
            # ingredient_index=5 is out of range for a 1-element recipeIngredients list.
            "instructions": [
                {
                    "order": 0,
                    "content": [{"t": "ref", "ingredient_index": 5}],
                }
            ],
        },
    )

    assert response.status_code == 422
    detail_text = str(response.json()["detail"])
    assert "ingredient_index" in detail_text
    assert "out of range" in detail_text


def test_post_recipe_with_negative_ingredient_index_returns_422(client):
    # The lower bound of the range check (0 <= ingredient_index < len) must also
    # reject a negative index — Python list indexing would otherwise silently
    # wrap -1 to the last element.
    _seed_recipe_kind(client)
    client.post("/ingredient", json={"name": "flour"})

    response = client.post(
        "/recipe",
        json={
            "title": "Negative",
            "recipe_kind_id": 1,
            "recipeIngredients": [
                {"ingredient_id": 1, "order": 0},
            ],
            "instructions": [
                {
                    "order": 0,
                    "content": [{"t": "ref", "ingredient_index": -1}],
                }
            ],
        },
    )

    assert response.status_code == 422
    detail_text = str(response.json()["detail"])
    assert "ingredient_index" in detail_text
    assert "out of range" in detail_text


@pytest.mark.usefixtures("seeded_kind_and_flour")
def test_put_recipe_scalar_only_preserves_nested_children(client):
    # A scalar-only PUT (title change) must not wipe the recipe's pre-existing
    # nested ingredients/instructions — RecipeUpdate carries no nested fields, so
    # the junction/instruction rows are untouched and the read-back re-hydrates them.
    client.post(
        "/recipe",
        json={
            "title": "Original",
            "recipe_kind_id": 1,
            "recipeIngredients": [
                {"ingredient_id": 1, "order": 0, "qty": 500, "unit": "g"},
            ],
            "instructions": [
                {"order": 0, "content": [{"t": "text", "v": "Mix."}]},
            ],
        },
    )

    response = client.put("/recipe/1", json={"title": "Renamed"})

    assert response.status_code == 200
    body = response.json()
    assert body["title"] == "Renamed"
    assert len(body["recipeIngredients"]) == 1
    assert body["recipeIngredients"][0]["qty"] == 500
    assert body["recipeIngredients"][0]["unit"] == "g"
    assert body["recipeIngredients"][0]["ingredient"]["name"] == "flour"
    assert len(body["instructions"]) == 1
    assert body["instructions"][0]["content"][0]["v"] == "Mix."


def test_post_recipe_with_abbreviation_returns_it(client):
    _seed_recipe_kind(client)
    response = client.post(
        "/recipe", json={"title": "Beef Chili", "recipe_kind_id": 1, "abbreviation": "BC"}
    )
    assert response.status_code == 200
    assert response.json()["abbreviation"] == "BC"
    list_response = client.get("/recipes/")
    assert list_response.status_code == 200
    assert list_response.json()[0]["abbreviation"] == "BC"


def test_post_recipe_abbreviation_is_stripped(client):
    _seed_recipe_kind(client)
    response = client.post(
        "/recipe", json={"title": "Beef Chili", "recipe_kind_id": 1, "abbreviation": "  BC  "}
    )
    assert response.status_code == 200
    assert response.json()["abbreviation"] == "BC"


def test_post_recipe_blank_abbreviation_becomes_null(client):
    _seed_recipe_kind(client)
    response = client.post(
        "/recipe", json={"title": "Beef Chili", "recipe_kind_id": 1, "abbreviation": "   "}
    )
    assert response.status_code == 200
    assert response.json()["abbreviation"] is None


def test_post_recipe_abbreviation_not_unique(client):
    _seed_recipe_kind(client)
    first = client.post(
        "/recipe", json={"title": "Beef Chili", "recipe_kind_id": 1, "abbreviation": "BC"}
    )
    second = client.post(
        "/recipe", json={"title": "Bean Curry", "recipe_kind_id": 1, "abbreviation": "BC"}
    )
    assert first.status_code == 200
    assert second.status_code == 200
    assert first.json()["abbreviation"] == "BC"
    assert second.json()["abbreviation"] == "BC"


def test_put_recipe_sets_abbreviation(client):
    _seed_recipe_kind(client)
    client.post("/recipe", json={"title": "Pancakes", "recipe_kind_id": 1})
    response = client.put("/recipe/1", json={"abbreviation": "PC"})
    assert response.status_code == 200
    body = response.json()
    assert body["abbreviation"] == "PC"
    assert body["title"] == "Pancakes"


def test_put_recipe_explicit_null_clears_abbreviation(client):
    _seed_recipe_kind(client)
    client.post("/recipe", json={"title": "Pancakes", "recipe_kind_id": 1, "abbreviation": "PC"})
    assert client.get("/recipe/1").json()["abbreviation"] == "PC"
    response = client.put("/recipe/1", json={"abbreviation": None})
    assert response.status_code == 200
    assert response.json()["abbreviation"] is None


def test_put_recipe_blank_abbreviation_becomes_null(client):
    _seed_recipe_kind(client)
    client.post("/recipe", json={"title": "Pancakes", "recipe_kind_id": 1, "abbreviation": "PC"})
    response = client.put("/recipe/1", json={"abbreviation": "  "})
    assert response.status_code == 200
    assert response.json()["abbreviation"] is None


def test_put_recipe_explicit_null_title_returns_422(client):
    _seed_recipe_kind(client)
    client.post("/recipe", json={"title": "Pancakes", "recipe_kind_id": 1})
    before = client.get("/recipe/1").json()
    response = client.put("/recipe/1", json={"title": None})
    assert response.status_code == 422
    assert client.get("/recipe/1").json() == before


def test_put_recipe_explicit_null_recipe_kind_id_returns_422(client):
    _seed_recipe_kind(client)
    client.post("/recipe", json={"title": "Pancakes", "recipe_kind_id": 1})
    before = client.get("/recipe/1").json()
    response = client.put("/recipe/1", json={"recipe_kind_id": None})
    assert response.status_code == 422
    assert client.get("/recipe/1").json() == before
