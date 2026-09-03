from typing import get_args

import pytest
from sqlmodel import Session, select

from app import (
    instantiate_db_ingredients,
    instantiate_db_pantry,
    instantiate_db_products,
    instantiate_db_rooms,
    instantiate_db_sample_recipe_ingredients,
)
from enums import ContainerUnit, densityUnitsEnum, eachUnitsEnum, massUnitsEnum, volumeUnitsEnum
from models.ingredient import Ingredient
from models.pantry import PantryItem
from services.sample_recipes_fixture import SAMPLE_RECIPE_INGREDIENTS


@pytest.mark.skip(
    reason="DailyNote router intentionally deferred — see "
    "plans/backend/reviews/push-review-backend-consolidation.md "
    "Review 1 item 11 and memory dailynote-feature-intent. "
    "Schema is stable; CRUD/UI is future work."
)
class TestDailyNoteRouterDeferred:
    def test_post_daily_note_creates(self, client):
        pytest.fail("Awaiting routers/daily_notes.py — implement and remove skip when ready.")

    def test_get_daily_notes_returns_list(self, client):
        pytest.fail("Awaiting routers/daily_notes.py — implement and remove skip when ready.")

    def test_get_daily_note_by_day(self, client):
        pytest.fail("Awaiting routers/daily_notes.py — implement and remove skip when ready.")

    def test_put_daily_note_updates_notes_field(self, client):
        pytest.fail("Awaiting routers/daily_notes.py — implement and remove skip when ready.")

    def test_delete_daily_note_removes(self, client):
        pytest.fail("Awaiting routers/daily_notes.py — implement and remove skip when ready.")


def test_mass_units_enum_values():
    assert massUnitsEnum.GRAMS.value == "g"
    assert massUnitsEnum.KILOGRAMS.value == "kg"
    assert massUnitsEnum.POUNDS.value == "lbm"
    assert massUnitsEnum.OUNCES.value == "ozm"
    assert len(massUnitsEnum) == 4


def test_volume_units_enum_values():
    assert volumeUnitsEnum.MILLILITERS.value == "mL"
    assert volumeUnitsEnum.LITERS.value == "L"
    assert volumeUnitsEnum.CUBIC_CENTIMETERS.value == "cm³"
    assert volumeUnitsEnum.GALLON.value == "gal"
    assert volumeUnitsEnum.QUART.value == "qt"
    assert volumeUnitsEnum.PINT.value == "pt"
    assert volumeUnitsEnum.CUP.value == "cup"
    assert volumeUnitsEnum.OUNCES.value == "fl oz"
    assert volumeUnitsEnum.TABLESPOON.value == "tbsp"
    assert volumeUnitsEnum.TEASPOON.value == "tsp"
    assert len(volumeUnitsEnum) == 10


def test_each_units_enum_values():
    assert eachUnitsEnum.EACH.value == "ea"


def test_sample_recipe_ingredient_units_are_valid_enum_members():
    # The autouse _skip_file_engine_bootstrap fixture in conftest.py monkeypatches
    # app.create_db_and_tables/app.needs_seed for every client-based test, so a
    # normal pytest run never seeds through the real app lifespan and would never
    # catch a re-introduced literal mismatch (e.g. an ASCII "cm^3" creeping back
    # in) in the fixture module. Check the raw literals against the enums directly.
    for row in SAMPLE_RECIPE_INGREDIENTS:
        mass_unit = row.get("massUnit")
        if mass_unit is not None:
            assert massUnitsEnum(mass_unit).value == mass_unit
        volume_unit = row.get("volumeUnit")
        if volume_unit is not None:
            assert volumeUnitsEnum(volume_unit).value == volume_unit


def test_pantry_seed_container_units_are_valid_enum_members(session: Session):
    # Mirror of test_sample_recipe_ingredient_units_are_valid_enum_members for the
    # pantry seed: the autouse _skip_file_engine_bootstrap fixture means no test
    # ever executes instantiate_db_pantry through the real app lifespan (the
    # sourdough/sample-recipe seed tests skip the pantry seeder by design), so a
    # re-introduced invalid containerUnit literal (e.g. "oz" for "ozm") would only
    # surface on a freshly seeded live DB (validate_strings=True raises LookupError
    # at bind time). Run the real seed chain here so the commit exercises that bind
    # validation, then read the rows back through the enum-typed column — the
    # multi-enum values_stored_enum returns plain value strings, not members.
    ingredients = instantiate_db_ingredients(session)
    instantiate_db_sample_recipe_ingredients(session)
    rooms = instantiate_db_rooms(session)
    products = instantiate_db_products(session)
    instantiate_db_pantry(session, ingredients, products, rooms)
    session.commit()

    pantry_items = session.exec(select(PantryItem)).all()
    assert len(pantry_items) == 3
    valid_values = {member.value for enum_class in get_args(ContainerUnit) for member in enum_class}
    for item in pantry_items:
        assert item.containerUnit in valid_values


def test_density_units_enum_is_cartesian_product():
    members = list(densityUnitsEnum)
    assert len(members) == len(massUnitsEnum) * len(volumeUnitsEnum)
    assert any(m.value == "g/mL" for m in members)
    assert any(m.value == "lbm/gal" for m in members)


def test_post_ingredient_invalid_mass_unit_returns_422(client):
    response = client.post("/ingredient", json={"name": "x", "massUnit": "INVALID"})
    assert response.status_code == 422


def test_post_ingredient_invalid_volume_unit_returns_422(client):
    response = client.post("/ingredient", json={"name": "x", "volumeUnit": "INVALID"})
    assert response.status_code == 422


def test_ingredient_each_unit_conversion_is_deferred():
    # Placeholder marking deferred scope, not a bug: eachUnitsEnum-based
    # density/conversion math on Ingredient (e.g. "1 egg = 50g = 60mL") is
    # intentionally not yet implemented — distinct from eachUnitsEnum values
    # being valid PantryItem/Product.containerUnit entries. No Ingredient
    # field is typed against eachUnitsEnum yet.
    assert "eachUnit" not in Ingredient.model_fields
