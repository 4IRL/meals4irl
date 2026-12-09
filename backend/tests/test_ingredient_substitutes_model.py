import pytest
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from models.ingredient import Ingredient
from models.ingredient_substitute import IngredientSubstitute


def _seed_ingredient(session: Session, name: str = "lemons") -> int:
    ingredient = Ingredient(name=name)
    session.add(ingredient)
    session.commit()
    return ingredient.id


def _assert_commit_raises(session: Session, expected_fragment: str) -> None:
    with pytest.raises(IntegrityError) as exc_info:
        session.commit()
    session.rollback()
    assert expected_fragment in str(exc_info.value)


def test_link_round_trips(session: Session):
    lemons_id = _seed_ingredient(session, "lemons")
    limes_id = _seed_ingredient(session, "limes")
    session.add(IngredientSubstitute(ingredient_id=lemons_id, substitute_id=limes_id))
    session.commit()

    assert session.get(IngredientSubstitute, (lemons_id, limes_id)) is not None


def test_self_substitution_violates_check(session: Session):
    lemons_id = _seed_ingredient(session, "lemons")
    session.add(IngredientSubstitute(ingredient_id=lemons_id, substitute_id=lemons_id))

    _assert_commit_raises(session, "ck_ingredientsubstitute_not_self")


def test_duplicate_pair_violates_primary_key(session: Session):
    lemons_id = _seed_ingredient(session, "lemons")
    limes_id = _seed_ingredient(session, "limes")
    session.add(IngredientSubstitute(ingredient_id=lemons_id, substitute_id=limes_id))
    session.commit()

    # Raw SQL bypasses the identity map, so the duplicate reaches SQLite without an SAWarning.
    with pytest.raises(IntegrityError) as exc_info:
        session.connection().exec_driver_sql(
            "INSERT INTO ingredientsubstitute (ingredient_id, substitute_id) VALUES (?, ?)",
            (lemons_id, limes_id),
        )
    session.rollback()
    assert "UNIQUE" in str(exc_info.value)


def test_unknown_ingredient_violates_foreign_key(session: Session):
    lemons_id = _seed_ingredient(session, "lemons")
    session.add(IngredientSubstitute(ingredient_id=lemons_id, substitute_id=999))

    _assert_commit_raises(session, "FOREIGN KEY")


def test_reverse_direction_is_a_distinct_row(session: Session):
    lemons_id = _seed_ingredient(session, "lemons")
    limes_id = _seed_ingredient(session, "limes")
    session.add(IngredientSubstitute(ingredient_id=lemons_id, substitute_id=limes_id))
    session.add(IngredientSubstitute(ingredient_id=limes_id, substitute_id=lemons_id))
    session.commit()

    assert session.get(IngredientSubstitute, (lemons_id, limes_id)) is not None
    assert session.get(IngredientSubstitute, (limes_id, lemons_id)) is not None


def test_deleting_ingredient_cascades_both_sides(session: Session):
    lemons_id = _seed_ingredient(session, "lemons")
    limes_id = _seed_ingredient(session, "limes")
    oranges_id = _seed_ingredient(session, "oranges")
    session.add(IngredientSubstitute(ingredient_id=lemons_id, substitute_id=limes_id))
    session.add(IngredientSubstitute(ingredient_id=limes_id, substitute_id=lemons_id))
    session.add(IngredientSubstitute(ingredient_id=oranges_id, substitute_id=lemons_id))
    session.add(IngredientSubstitute(ingredient_id=limes_id, substitute_id=oranges_id))
    session.commit()

    session.delete(session.get(Ingredient, lemons_id))
    session.commit()
    session.expire_all()

    remaining_pairs = [
        (link.ingredient_id, link.substitute_id)
        for link in session.exec(select(IngredientSubstitute)).all()
    ]
    assert remaining_pairs == [(limes_id, oranges_id)]


def test_ddl_declares_on_delete_cascade(session: Session):
    fk_rows = (
        session.connection()
        .exec_driver_sql("PRAGMA foreign_key_list(ingredientsubstitute)")
        .all()
    )

    assert len(fk_rows) == 2
    assert {fk_row[2] for fk_row in fk_rows} == {"ingredient"}
    assert {fk_row[3] for fk_row in fk_rows} == {"ingredient_id", "substitute_id"}
    assert all(fk_row[6] == "CASCADE" for fk_row in fk_rows)
