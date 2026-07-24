"""Snapshot + integrity test for the sourdough boule canonical seed.

Drives the seed functions in the same order as `app.lifespan`, then asserts:

  1. RecipeIngredientLink rows == 5 and RecipeInstruction rows == 6 for the
     sourdough recipe.
  2. `render_canonical(...)` of the seeded recipe exactly equals
     `SOURDOUGH_CANONICAL_TEXT` — catches any drift between fixture data,
     seeder, and renderer in a single assertion.
  3. Every RefSegment `ri_id` in any instruction's `content` resolves to one of
     the seeded RecipeIngredientLink ids — belt-and-suspenders check that the
     index → ri_id resolution in the seeder didn't typo through to a stale ref.
"""

import pytest
from sqlmodel import Session, select

from app import (
    instantiate_db_ingredients,
    instantiate_db_recipe_kinds,
    instantiate_db_recipes,
    seed_recipe_from_fixture,
)
from models.ingredient import Ingredient
from models.recipe import Recipe
from models.recipe_ingredient import RecipeIngredientLink
from models.recipe_instruction import RecipeInstruction
from services.canonical_recipe import render_canonical
from services.sourdough_fixture import SOURDOUGH_CANONICAL_TEXT, SOURDOUGH_DATA


def test_sourdough_boule_seed_renders_canonical(session: Session) -> None:
    # 1) Drive the seeders in the same order the lifespan does. Only the seeders
    # that touch the sourdough recipe + its lookups are necessary; the others
    # (pantry, users, meal_plans) would add unrelated rows and are skipped.
    instantiate_db_ingredients(session)
    recipe_kinds = instantiate_db_recipe_kinds(session)
    instantiate_db_recipes(session, recipe_kinds)
    # Flush parents (Recipe + Ingredient rows) so their PKs are populated before
    # the fixture seed attaches links/instructions — the same ordering the
    # lifespan's `instantiate_db_recipe_links` relies on.
    session.flush()
    seed_recipe_from_fixture(session, SOURDOUGH_DATA)
    session.commit()

    # 2) Resolve the sourdough Recipe by title (seeder writes recipe_id derived
    # from the freshly-inserted Recipe row's PK; don't hardcode `id=3`).
    recipe = session.exec(
        select(Recipe).where(Recipe.title == SOURDOUGH_DATA["title"])
    ).one()

    # 3) Count assertions: 5 ingredient-links + 6 instructions.
    junction_rows = session.exec(
        select(RecipeIngredientLink)
        .where(RecipeIngredientLink.recipe_id == recipe.id)
        .order_by(RecipeIngredientLink.order)
    ).all()
    assert len(junction_rows) == 5

    instruction_rows = session.exec(
        select(RecipeInstruction)
        .where(RecipeInstruction.recipe_id == recipe.id)
        .order_by(RecipeInstruction.order)
    ).all()
    assert len(instruction_rows) == 6

    # 4) Build the (RecipeIngredientLink, Ingredient) pairs the renderer expects.
    ingredient_rows = session.exec(
        select(RecipeIngredientLink, Ingredient)
        .join(Ingredient, RecipeIngredientLink.ingredient_id == Ingredient.id)
        .where(RecipeIngredientLink.recipe_id == recipe.id)
        .order_by(RecipeIngredientLink.order)
    ).all()

    # 5) Snapshot assertion: rendered text must exactly equal the fixture.
    rendered = render_canonical(recipe, ingredient_rows, instruction_rows)
    assert rendered == SOURDOUGH_CANONICAL_TEXT

    # 6) Ref-segment integrity loop: every `ri_id` in any instruction's content
    # must resolve to one of the recipe's RecipeIngredientLink rows.
    ri_ids = {ri.id for ri in junction_rows}
    for instruction in instruction_rows:
        for segment in instruction.content:
            if segment.get("t") == "ref":
                assert segment["ri_id"] in ri_ids, (
                    f"Instruction order={instruction.order} references unknown "
                    f"ri_id={segment['ri_id']}; known ids={sorted(ri_ids)}"
                )


def test_sourdough_boule_seed_raises_when_ingredient_missing(session: Session) -> None:
    """The `len(matches) != 1` guard must raise when a fixture ingredient is absent.

    Seed the recipe kinds + recipes (so the sourdough Recipe resolves by title) but
    deliberately skip `instantiate_db_ingredients`, so the first fixture ingredient
    lookup finds zero candidate rows and the seeder aborts the whole seed.
    """
    recipe_kinds = instantiate_db_recipe_kinds(session)
    instantiate_db_recipes(session, recipe_kinds)

    session.flush()
    with pytest.raises(RuntimeError, match="expected exactly one Ingredient row"):
        seed_recipe_from_fixture(session, SOURDOUGH_DATA)


def test_sourdough_boule_seed_raises_when_ingredient_ambiguous(session: Session) -> None:
    """The `len(matches) != 1` guard must also raise on the >1 side.

    Seed everything the happy path needs, then insert a duplicate Ingredient row
    matching the first fixture spec's name + qualifiers so its lookup returns two
    candidates instead of one.
    """
    instantiate_db_ingredients(session)
    recipe_kinds = instantiate_db_recipe_kinds(session)
    instantiate_db_recipes(session, recipe_kinds)

    first_spec = SOURDOUGH_DATA["ingredients"][0]
    session.add(Ingredient(name=first_spec["name"], qualifiers=first_spec["qualifiers"]))

    session.flush()
    with pytest.raises(RuntimeError, match="expected exactly one Ingredient row"):
        seed_recipe_from_fixture(session, SOURDOUGH_DATA)
