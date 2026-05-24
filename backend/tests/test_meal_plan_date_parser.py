from datetime import date, datetime

import pytest
from pydantic import ValidationError

from models.meal_plan import _parse_iso_z_date, MealPlanCreate, MealPlanUpdate


def test_parse_iso_z_date_z_suffix_returns_date():
    result = _parse_iso_z_date("2026-05-14T00:00:00Z")
    assert result == date(2026, 5, 14)
    assert isinstance(result, date)
    assert not isinstance(result, datetime)


def test_parse_iso_z_date_bare_date_string_is_parsed_by_fromisoformat():
    result = _parse_iso_z_date("2026-05-14")
    assert result == date(2026, 5, 14)
    assert isinstance(result, date)
    assert not isinstance(result, datetime)


def test_parse_iso_z_date_date_object_passes_through():
    input_value = date(2026, 5, 14)
    result = _parse_iso_z_date(input_value)
    assert result is input_value


def test_parse_iso_z_date_datetime_object_passes_through():
    input_value = datetime(2026, 5, 14, 0, 0, 0)
    result = _parse_iso_z_date(input_value)
    assert result is input_value


def test_parse_iso_z_date_non_z_offset_uses_wall_clock_date_ignoring_offset():
    result = _parse_iso_z_date("2026-05-14T00:00:00+05:00")
    assert result == date(2026, 5, 14)
    assert isinstance(result, date)
    assert not isinstance(result, datetime)


def test_meal_plan_create_malformed_date_raises_validation_error():
    with pytest.raises(ValidationError) as exc_info:
        MealPlanCreate.model_validate(
            {"date": "not-a-date", "mealOfDay": "Breakfast", "user_id": 1, "recipe_id": 1}
        )
    errors = exc_info.value.errors()
    assert any(err["loc"] == ("date",) for err in errors)


def test_meal_plan_update_malformed_date_raises_validation_error():
    with pytest.raises(ValidationError) as exc_info:
        MealPlanUpdate.model_validate({"date": "not-a-date"})
    errors = exc_info.value.errors()
    assert any(err["loc"] == ("date",) for err in errors)


def test_parse_iso_z_date_none_passes_through():
    # The bare helper is permissive — only the validator on MealPlanUpdate enforces no-null.
    assert _parse_iso_z_date(None) is None


def test_meal_plan_update_explicit_null_date_raises_validation_error():
    with pytest.raises(ValidationError) as exc_info:
        MealPlanUpdate.model_validate({"date": None})
    errors = exc_info.value.errors()
    assert any(err["loc"] == ("date",) for err in errors)
    assert any("date cannot be null" in err["msg"] for err in errors)


def test_parse_iso_z_date_non_string_non_date_passes_through_but_meal_plan_create_rejects():
    assert _parse_iso_z_date(12345) == 12345
    with pytest.raises(ValidationError) as exc_info:
        MealPlanCreate.model_validate(
            {"date": 12345, "mealOfDay": "Breakfast", "user_id": 1, "recipe_id": 1}
        )
    errors = exc_info.value.errors()
    assert any(err["loc"] == ("date",) for err in errors)
