from models.ingredient import Ingredient, IngredientUpdate
from routers._utils import apply_update


def test_apply_update_writes_only_explicitly_set_fields():
    ingredient = Ingredient(name="butter", qualifiers=["unsalted"], density=14.125, massUnit="g", volumeUnit="tbsp")
    update = IngredientUpdate(qualifiers=["salted"])

    apply_update(ingredient, update)

    assert ingredient.qualifiers == ["salted"]
    assert ingredient.name == "butter"
    assert ingredient.density == 14.125
    assert ingredient.massUnit == "g"
    assert ingredient.volumeUnit == "tbsp"


def test_apply_update_with_empty_payload_is_a_no_op():
    ingredient = Ingredient(name="strawberries", qualifiers=["dried"], density=0.6, massUnit="g", volumeUnit="mL")
    update = IngredientUpdate()

    apply_update(ingredient, update)

    assert ingredient.name == "strawberries"
    assert ingredient.qualifiers == ["dried"]
    assert ingredient.density == 0.6
    assert ingredient.massUnit == "g"
    assert ingredient.volumeUnit == "mL"


def test_apply_update_explicit_null_clears_optional_field():
    ingredient = Ingredient(name="nut", qualifiers=["walnut"], density=0.5, massUnit="g", volumeUnit="mL")
    update = IngredientUpdate(qualifiers=None)

    apply_update(ingredient, update)

    assert ingredient.qualifiers is None
    assert ingredient.name == "nut"
    assert ingredient.density == 0.5


def test_apply_update_skips_excluded_fields():
    ingredient = Ingredient(name="butter", qualifiers=["unsalted"], density=14.125, massUnit="g", volumeUnit="tbsp")
    update = IngredientUpdate(name="margarine", qualifiers=["salted"])

    apply_update(ingredient, update, exclude=frozenset({"qualifiers"}))

    assert ingredient.name == "margarine"
    assert ingredient.qualifiers == ["unsalted"]
