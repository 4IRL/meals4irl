import pytest

from enums import densityUnitsEnum, eachUnitsEnum, massUnitsEnum, volumeUnitsEnum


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


def test_density_units_enum_is_cartesian_product():
    members = list(densityUnitsEnum)
    assert len(members) == len(massUnitsEnum) * len(volumeUnitsEnum)
    assert any(m.value == "g/mL" for m in members)
    assert any(m.value == "lbm/gal" for m in members)


@pytest.mark.xfail(
    strict=False,
    reason="Ingredient.massUnit is still str | None; "
    "enum validation deferred per enums.py docstring.",
)
def test_post_ingredient_invalid_mass_unit_returns_422(client):
    response = client.post("/ingredient", json={"name": "x", "massUnit": "INVALID"})
    assert response.status_code == 422


@pytest.mark.xfail(
    strict=False,
    reason="Ingredient.volumeUnit is still str | None; "
    "enum validation deferred per enums.py docstring.",
)
def test_post_ingredient_invalid_volume_unit_returns_422(client):
    response = client.post("/ingredient", json={"name": "x", "volumeUnit": "INVALID"})
    assert response.status_code == 422


@pytest.mark.skip(
    reason="Canonical recipe renderer not yet implemented — "
    "see plans/backend/recipe-canonical-format-and-seeding.md Step 3."
)
def test_render_canonical_returns_three_section_markdown():
    pytest.fail(
        "Awaiting canonical recipe renderer — implement and remove skip when ready."
    )


@pytest.mark.skip(
    reason="POST /recipe/draft AI normalization stub not yet implemented — "
    "see plans/backend/recipe-canonical-format-and-seeding.md Step 8."
)
def test_post_recipe_draft_normalizes_input_to_canonical_markdown():
    pytest.fail(
        "Awaiting POST /recipe/draft AI stub — implement and remove skip when ready."
    )


@pytest.mark.skip(
    reason="Frontend qualifier-shape alignment is deferred per Review 2 minor item "
    "resolution: backend canonical is `qualifiers: str`, but frontend still ships "
    "`string[]`. This test should fail on purpose when the frontend tightens — that "
    "is the observable alignment moment."
)
def test_post_ingredient_qualifiers_accepts_only_string_not_array():
    pytest.fail(
        "Awaiting frontend qualifier-shape migration — implement and remove skip when ready."
    )
