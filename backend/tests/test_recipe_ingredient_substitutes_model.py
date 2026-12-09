import pytest
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from models.ingredient import Ingredient
from models.recipe import Recipe
from models.recipe_ingredient import RecipeIngredientLink
from models.recipe_ingredient_substitute import RecipeIngredientSubstitute
from models.recipe_kind import RecipeKind


def _seed_ingredient(session: Session, name: str) -> int:
    ingredient = Ingredient(name=name)
    session.add(ingredient)
    session.commit()
    return ingredient.id


def _seed_recipe_line(session: Session, ingredient_id: int, title: str = "Cake") -> int:
    """Create a recipe (and its kind) with one ingredient line; return the line's id."""
    recipe_kind = RecipeKind(name=f"{title} kind", color="#3b82f6")
    session.add(recipe_kind)
    session.flush()
    recipe = Recipe(title=title, recipe_kind_id=recipe_kind.id)
    session.add(recipe)
    session.flush()
    line = RecipeIngredientLink(recipe_id=recipe.id, ingredient_id=ingredient_id, order=0)
    session.add(line)
    session.commit()
    return line.id


def _assert_commit_raises(session: Session, expected_fragment: str) -> None:
    with pytest.raises(IntegrityError) as exc_info:
        session.commit()
    session.rollback()
    assert expected_fragment in str(exc_info.value)


def _remaining_pairs(session: Session) -> list[tuple[int, int]]:
    session.expire_all()
    return [
        (link.recipe_ingredient_id, link.substitute_id)
        for link in session.exec(select(RecipeIngredientSubstitute)).all()
    ]


def test_link_round_trips(session: Session) -> None:
    oil_id = _seed_ingredient(session, "oil")
    butter_id = _seed_ingredient(session, "butter")
    line_id = _seed_recipe_line(session, oil_id)
    session.add(RecipeIngredientSubstitute(recipe_ingredient_id=line_id, substitute_id=butter_id))
    session.commit()
    session.expire_all()

    stored_link = session.get(RecipeIngredientSubstitute, (line_id, butter_id))
    assert stored_link is not None
    assert stored_link.recipe_ingredient_id == line_id
    assert stored_link.substitute_id == butter_id
    assert stored_link.qty is None
    assert stored_link.unit is None


def test_link_round_trips_amount(session: Session) -> None:
    butter_id = _seed_ingredient(session, "butter")
    oil_id = _seed_ingredient(session, "oil")
    line_id = _seed_recipe_line(session, butter_id)
    session.add(
        RecipeIngredientSubstitute(
            recipe_ingredient_id=line_id, substitute_id=oil_id, qty=0.75, unit="cup"
        )
    )
    session.commit()
    session.expire_all()

    stored_link = session.get(RecipeIngredientSubstitute, (line_id, oil_id))
    assert stored_link is not None
    assert stored_link.qty == 0.75
    assert stored_link.unit == "cup"


def test_duplicate_pair_violates_primary_key(session: Session) -> None:
    oil_id = _seed_ingredient(session, "oil")
    butter_id = _seed_ingredient(session, "butter")
    line_id = _seed_recipe_line(session, oil_id)
    session.add(RecipeIngredientSubstitute(recipe_ingredient_id=line_id, substitute_id=butter_id))
    session.commit()

    # Raw SQL bypasses the identity map, so the duplicate reaches SQLite without an SAWarning.
    with pytest.raises(IntegrityError) as exc_info:
        session.connection().exec_driver_sql(
            "INSERT INTO recipeingredientsubstitute (recipe_ingredient_id, substitute_id) "
            "VALUES (?, ?)",
            (line_id, butter_id),
        )
    session.rollback()
    assert "UNIQUE" in str(exc_info.value)


def test_unknown_recipe_ingredient_violates_foreign_key(session: Session) -> None:
    butter_id = _seed_ingredient(session, "butter")
    session.add(RecipeIngredientSubstitute(recipe_ingredient_id=999, substitute_id=butter_id))

    _assert_commit_raises(session, "FOREIGN KEY")


def test_unknown_substitute_violates_foreign_key(session: Session) -> None:
    oil_id = _seed_ingredient(session, "oil")
    line_id = _seed_recipe_line(session, oil_id)
    session.add(RecipeIngredientSubstitute(recipe_ingredient_id=line_id, substitute_id=999))

    _assert_commit_raises(session, "FOREIGN KEY")


def test_deleting_recipe_ingredient_line_cascades(session: Session) -> None:
    oil_id = _seed_ingredient(session, "oil")
    butter_id = _seed_ingredient(session, "butter")
    margarine_id = _seed_ingredient(session, "margarine")
    cake_line_id = _seed_recipe_line(session, oil_id, "Cake")
    bread_line_id = _seed_recipe_line(session, oil_id, "Bread")
    session.add(RecipeIngredientSubstitute(recipe_ingredient_id=cake_line_id, substitute_id=butter_id))
    session.add(RecipeIngredientSubstitute(recipe_ingredient_id=bread_line_id, substitute_id=margarine_id))
    session.commit()

    session.connection().exec_driver_sql(
        "DELETE FROM recipeingredientlink WHERE id = ?", (cake_line_id,)
    )
    session.commit()

    assert _remaining_pairs(session) == [(bread_line_id, margarine_id)]


def test_deleting_substitute_ingredient_cascades(session: Session) -> None:
    oil_id = _seed_ingredient(session, "oil")
    butter_id = _seed_ingredient(session, "butter")
    margarine_id = _seed_ingredient(session, "margarine")
    line_id = _seed_recipe_line(session, oil_id)
    session.add(RecipeIngredientSubstitute(recipe_ingredient_id=line_id, substitute_id=butter_id))
    session.add(RecipeIngredientSubstitute(recipe_ingredient_id=line_id, substitute_id=margarine_id))
    session.commit()

    session.delete(session.get(Ingredient, butter_id))
    session.commit()

    assert _remaining_pairs(session) == [(line_id, margarine_id)]


def test_ddl_declares_on_delete_cascade(session: Session) -> None:
    fk_rows = (
        session.connection()
        .exec_driver_sql("PRAGMA foreign_key_list(recipeingredientsubstitute)")
        .all()
    )

    # PRAGMA columns: id, seq, table, from, to, on_update, on_delete, match.
    referenced_by_column = {fk_row[3]: (fk_row[2], fk_row[4]) for fk_row in fk_rows}
    assert referenced_by_column == {
        "recipe_ingredient_id": ("recipeingredientlink", "id"),
        "substitute_id": ("ingredient", "id"),
    }
    assert all(fk_row[6] == "CASCADE" for fk_row in fk_rows)
