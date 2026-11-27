"""Seed test for the sample recipes ported from the frontend `database.ts` mock.

Drives the seed functions in lifespan order, then asserts every fixture recipe
(sourdough + the seven sample meals) lands in the DB with the expected junction +
instruction counts and renders through `render_canonical` without error. Also pins
that the four formerly-stubbed recipes now seed their *authored* ingredients (e.g.
Steak renders ribeye, not the old flour/sugar/baking-powder placeholder).
"""

from app import (
    instantiate_db_ingredients,
    instantiate_db_recipe_kinds,
    instantiate_db_recipe_links,
    instantiate_db_recipes,
    instantiate_db_sample_recipe_ingredients,
)
from enums import unit_value
from models.ingredient import Ingredient
from models.recipe import Recipe
from models.recipe_ingredient import RecipeIngredientLink
from models.recipe_instruction import RecipeInstruction
from services.canonical_recipe import render_canonical
from services.sample_recipes_fixture import SAMPLE_RECIPES
from services.sourdough_fixture import SOURDOUGH_DATA

from sqlmodel import Session, select


def _seed_all(session: Session) -> None:
    """Run the recipe-relevant seeders in the same order as `app.lifespan`."""
    instantiate_db_ingredients(session)
    instantiate_db_sample_recipe_ingredients(session)
    recipe_kinds = instantiate_db_recipe_kinds(session)
    instantiate_db_recipes(session, recipe_kinds)
    instantiate_db_recipe_links(session)
    session.commit()


def _render(session: Session, recipe: Recipe) -> str:
    ingredient_rows = session.exec(
        select(RecipeIngredientLink, Ingredient)
        .join(Ingredient, RecipeIngredientLink.ingredient_id == Ingredient.id)
        .where(RecipeIngredientLink.recipe_id == recipe.id)
        .order_by(RecipeIngredientLink.order)
    ).all()
    instruction_rows = session.exec(
        select(RecipeInstruction)
        .where(RecipeInstruction.recipe_id == recipe.id)
        .order_by(RecipeInstruction.order)
    ).all()
    return render_canonical(recipe, ingredient_rows, instruction_rows)


def test_all_sample_recipes_seed_with_expected_counts(session: Session) -> None:
    _seed_all(session)

    # Every fixture recipe (sourdough + the seven samples) must exist exactly once.
    for data in (SOURDOUGH_DATA, *SAMPLE_RECIPES):
        recipe = session.exec(
            select(Recipe).where(Recipe.title == data["title"])
        ).one()

        junction_rows = session.exec(
            select(RecipeIngredientLink).where(RecipeIngredientLink.recipe_id == recipe.id)
        ).all()
        assert len(junction_rows) == len(data["ingredients"]), data["title"]

        instruction_rows = session.exec(
            select(RecipeInstruction).where(RecipeInstruction.recipe_id == recipe.id)
        ).all()
        assert len(instruction_rows) == len(data["instructions"]), data["title"]

        # Renders cleanly with the three canonical headers in order.
        rendered = _render(session, recipe)
        notes_idx = rendered.index("Notes")
        ingredients_idx = rendered.index("Ingredients")
        instructions_idx = rendered.index("Instructions")
        assert notes_idx < ingredients_idx < instructions_idx, data["title"]


def test_authored_ingredients_replace_the_old_stub(session: Session) -> None:
    """The four formerly-placeholder recipes seed real ingredients, not the
    flour/sugar/baking-powder stub the frontend mock carried."""
    _seed_all(session)

    steak = session.exec(
        select(Recipe).where(Recipe.title == "Steak and Potatoes")
    ).one()
    rendered = _render(session, steak)

    assert "ribeye steaks" in rendered
    assert "potatoes, cubed" in rendered
    # The old copy-paste stub would have rendered these; the authored list must not.
    assert "baking powder" not in rendered
    assert "sugar, white, granulated" not in rendered


def test_sample_egg_ingredient_seeds_a_per_each_density(session: Session) -> None:
    """F31: the sample egg is the per-`ea` density example (50 g per `ea`)."""
    _seed_all(session)

    egg = session.exec(select(Ingredient).where(Ingredient.name == "egg")).one()

    assert egg.volumeUnit == "ea"
    assert egg.density == 50
    assert unit_value(egg.massUnit) == "g"
