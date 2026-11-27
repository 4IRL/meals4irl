"""Pure-function tests for helpers in enums.py."""

from enums import massUnitsEnum, unit_value


def test_unit_value_returns_none_for_none():
    assert unit_value(None) is None


def test_unit_value_returns_plain_value_for_enum_member():
    assert unit_value(massUnitsEnum.GRAMS) == "g"
    assert type(unit_value(massUnitsEnum.GRAMS)) is str


def test_unit_value_returns_plain_string_unchanged():
    assert unit_value("fl oz") == "fl oz"
