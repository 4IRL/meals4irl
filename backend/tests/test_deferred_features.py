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
from enums import ContainerUnit, IngredientLineUnit, countUnitsEnum, densityUnitsEnum, massUnitsEnum, volumeUnitsEnum
from models.ingredient import Ingredient, IngredientCreate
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


def test_count_units_enum_values():
    assert [member.value for member in countUnitsEnum] == ["ea"]


PACKAGING_DESCRIPTORS = {"jar", "box", "bag", "can", "bottle", "carton", "pkg"}


def test_container_unit_vocabulary_is_measures_and_each():
    # F31 removed the packaging descriptors: a Product is sized in a measure or a count.
    assert get_args(ContainerUnit) == (massUnitsEnum, volumeUnitsEnum, countUnitsEnum)
    container_values = {member.value for enum_class in get_args(ContainerUnit) for member in enum_class}
    expected_values = (
        {member.value for member in massUnitsEnum}
        | {member.value for member in volumeUnitsEnum}
        | {"ea"}
    )
    assert container_values == expected_values


def test_ingredient_line_unit_is_measures_and_each():
    assert get_args(IngredientLineUnit) == (massUnitsEnum, volumeUnitsEnum, countUnitsEnum)
    line_unit_values = {member.value for enum_class in get_args(IngredientLineUnit) for member in enum_class}
    assert PACKAGING_DESCRIPTORS.isdisjoint(line_unit_values)


def test_sample_recipe_ingredient_units_are_valid_enum_members():
    # The autouse _skip_file_engine_bootstrap fixture in conftest.py monkeypatches
    # app.create_db_and_tables/app.needs_seed for every client-based test, so a
    # normal pytest run never seeds through the real app lifespan and would never
    # catch a re-introduced literal mismatch (e.g. an ASCII "cm^3" creeping back
    # in) in the fixture module. Check the raw literals against the enums directly.
    valid_volume_units = {m.value for m in volumeUnitsEnum} | {m.value for m in countUnitsEnum}
    for row in SAMPLE_RECIPE_INGREDIENTS:
        mass_unit = row.get("massUnit")
        if mass_unit is not None:
            assert massUnitsEnum(mass_unit).value == mass_unit
        volume_unit = row.get("volumeUnit")
        if volume_unit is not None:
            # F31: volumeUnit is the density's denominator, a volume unit or `ea`.
            assert volume_unit in valid_volume_units

    # F31: the seed egg carries a mass-per-`ea` density (50 g per egg).
    egg_rows = [row for row in SAMPLE_RECIPE_INGREDIENTS if row["name"] == "egg"]
    assert len(egg_rows) == 1
    egg = egg_rows[0]
    assert egg["volumeUnit"] == "ea"
    assert egg["density"] == 50
    assert egg["massUnit"] == "g"


def test_pantry_seed_rows_reference_products(session: Session):
    # The autouse _skip_file_engine_bootstrap fixture means no test ever executes
    # instantiate_db_products/instantiate_db_pantry through the real app lifespan,
    # so a seed row without a Product, or a Product seed row with an invalid
    # containerUnit literal (e.g. "oz" for "ozm"), would only surface on a freshly
    # seeded live DB (validate_strings=True raises LookupError at bind time). Run
    # the real seed chain here so the commit exercises that bind validation, then
    # read each pantry row's Product back through the enum-typed column — the
    # multi-enum values_stored_enum returns plain value strings, not members.
    ingredients = instantiate_db_ingredients(session)
    instantiate_db_sample_recipe_ingredients(session)
    rooms = instantiate_db_rooms(session)
    products = instantiate_db_products(session, ingredients)
    instantiate_db_pantry(session, products, rooms)
    session.commit()

    pantry_items = session.exec(select(PantryItem)).all()
    assert len(pantry_items) == 3
    valid_values = {member.value for enum_class in get_args(ContainerUnit) for member in enum_class}
    for item in pantry_items:
        assert item.product is not None
        assert item.product.containerUnit in valid_values

    # Pin each seed row to its intended Product (not just "some Product"), and the
    # worked-example Ragu row to the Pantry room. The other two rows are pinned as
    # unroomed on purpose: this is the seed's contract, so a change should fail here.
    pantry_room_id = rooms["Pantry"].id
    # Guard: a None id would let an unroomed Ragu row match the expected dict.
    assert pantry_room_id is not None
    room_id_by_product_name = {item.product.name: item.room_id for item in pantry_items}
    assert room_id_by_product_name == {
        "Strawberries": None,
        "Old World Style Traditional Spaghetti Sauce": pantry_room_id,
        "Kerrygold butter": None,
    }


def test_density_units_enum_is_cartesian_product():
    members = list(densityUnitsEnum)
    assert len(members) == len(massUnitsEnum) * (len(volumeUnitsEnum) + len(countUnitsEnum))
    assert any(m.value == "g/mL" for m in members)
    assert any(m.value == "g/ea" for m in members)
    assert any(m.value == "lbm/gal" for m in members)


def test_post_ingredient_invalid_mass_unit_returns_422(client):
    response = client.post("/ingredient", json={"name": "x", "massUnit": "INVALID"})
    assert response.status_code == 422


def test_post_ingredient_invalid_volume_unit_returns_422(client):
    response = client.post("/ingredient", json={"name": "x", "volumeUnit": "INVALID"})
    assert response.status_code == 422


def test_ingredient_volume_unit_accepts_each():
    # F31: a per-`ea` density lives in the existing volumeUnit column (DD-1), so
    # no separate "eachUnit" field is added to Ingredient.
    egg = IngredientCreate(name="egg", density=50, massUnit="g", volumeUnit="ea")
    assert egg.volumeUnit == countUnitsEnum.EACH
    assert "eachUnit" not in Ingredient.model_fields
