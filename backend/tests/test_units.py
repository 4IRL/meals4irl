"""Pure-function tests for services/unit_conversion.py.

No client/session fixture needed — matches test_deferred_features.py's
fixture-free enum-shape test style.
"""

import math

import pytest

from enums import massUnitsEnum, volumeUnitsEnum
from services.unit_conversion import convert_quantity, normalize_unit, unit_family

# Documented real-world factors — full-precision NIST/US-customary definitional
# values, stated here independently of MASS_TO_GRAMS/VOLUME_TO_ML in
# services/unit_conversion.py so a transposed or mistyped constant there (e.g.
# tbsp/tsp swapped) fails these tests instead of silently corrupting
# conversions. The rel=1e-4 tolerance in the parametrized tests below
# accommodates the service's 6-significant-figure rounding of these values
# while still catching any transposition (adjacent factors differ by >= ~3x).
DOCUMENTED_GRAMS_PER_MASS_UNIT: dict[str, float] = {
    "g": 1.0,
    "kg": 1000.0,
    "lbm": 453.59237,  # 1 avoirdupois pound (exact definition)
    "ozm": 28.349523125,  # 1 avoirdupois ounce (exact definition)
}

DOCUMENTED_ML_PER_VOLUME_UNIT: dict[str, float] = {
    "mL": 1.0,
    "cm³": 1.0,  # 1 cm³ ≡ 1 mL
    "L": 1000.0,
    "gal": 3785.411784,  # 1 US gallon (exact definition)
    "qt": 946.352946,  # 1 US quart (exact definition)
    "pt": 473.176473,  # 1 US pint (exact definition)
    "cup": 236.5882365,  # 1 US cup (exact definition)
    "fl oz": 29.5735295625,  # 1 US fluid ounce (exact definition)
    "tbsp": 14.78676478,  # 1 US tablespoon
    "tsp": 4.92892159,  # 1 US teaspoon
}


def test_documented_factor_tables_cover_every_enum_member():
    # Keeps the parametrized factor tests below honest: adding a unit to either
    # enum without a documented factor here fails loudly instead of leaving the
    # new unit's conversion factor unguarded.
    assert set(DOCUMENTED_GRAMS_PER_MASS_UNIT) == {member.value for member in massUnitsEnum}
    assert set(DOCUMENTED_ML_PER_VOLUME_UNIT) == {member.value for member in volumeUnitsEnum}


# The base-unit rows ("g"->"g", "mL"->"mL") hit convert_quantity's same-unit
# passthrough and never read the service's base factors. A wrong base factor is
# still caught through every other member's row, since each conversion divides
# by the base factor.
@pytest.mark.parametrize(("from_unit", "expected_grams"), sorted(DOCUMENTED_GRAMS_PER_MASS_UNIT.items()))
def test_convert_quantity_mass_unit_to_grams_factor(from_unit: str, expected_grams: float):
    assert convert_quantity(1, from_unit, "g") == pytest.approx(expected_grams, rel=1e-4)


@pytest.mark.parametrize(("from_unit", "expected_ml"), sorted(DOCUMENTED_ML_PER_VOLUME_UNIT.items()))
def test_convert_quantity_volume_unit_to_ml_factor(from_unit: str, expected_ml: float):
    assert convert_quantity(1, from_unit, "mL") == pytest.approx(expected_ml, rel=1e-4)


def test_convert_quantity_same_family_mass():
    # 1 avoirdupois pound = 16 oz. The stated POUNDS/OUNCES factors happen to
    # divide to exactly 16.0 (28.3495 * 16 == 453.592), but approx keeps this
    # robust to a precision-improving correction of either factor.
    assert convert_quantity(1, "lbm", "ozm") == pytest.approx(16.0, rel=1e-4)


def test_convert_quantity_same_family_volume():
    # Not exact-equal 16.0: 3785.41 / 236.588 ≈ 16.000008 given the stated
    # GALLON/CUP factors.
    assert convert_quantity(1, "gal", "cup") == pytest.approx(16.0, rel=1e-4)


def test_convert_quantity_cross_family_mass_to_volume_via_density():
    assert (
        convert_quantity(100, "g", "mL", density=1.0, density_mass_unit="g", density_volume_unit="mL")
        == 100.0
    )


def test_convert_quantity_cross_family_volume_to_mass_via_density():
    assert (
        convert_quantity(100, "mL", "g", density=1.0, density_mass_unit="g", density_volume_unit="mL")
        == 100.0
    )


def test_convert_quantity_same_unit_passthrough():
    assert convert_quantity(42.5, "g", "g") == 42.5


def test_convert_quantity_unrecognized_equal_units_raises():
    # _resolve(from_unit) runs before the from_member == to_member passthrough,
    # so an unrecognized-but-equal pair raises.
    with pytest.raises(ValueError, match="is not a recognized mass, volume or count unit"):
        convert_quantity(1, "bogus", "bogus")


def test_convert_quantity_cross_family_missing_density_raises():
    with pytest.raises(ValueError, match="Cross-family conversion requires ingredient density"):
        convert_quantity(100, "g", "mL", density=None, density_mass_unit="g", density_volume_unit="mL")


def test_convert_quantity_cross_family_missing_density_mass_unit_raises():
    with pytest.raises(ValueError, match="Cross-family conversion requires ingredient massUnit"):
        convert_quantity(100, "g", "mL", density=1.0, density_mass_unit=None, density_volume_unit="mL")


def test_convert_quantity_cross_family_missing_density_volume_unit_raises():
    with pytest.raises(ValueError, match="Cross-family conversion requires ingredient volumeUnit"):
        convert_quantity(100, "g", "mL", density=1.0, density_mass_unit="g", density_volume_unit=None)


def test_convert_quantity_unrecognized_from_unit_raises():
    # Invalid from_unit paired with a valid to_unit — distinct from the
    # to_unit case below, since _resolve() validates each side via a separate
    # call and the to_unit check is only reached after from_unit passes.
    with pytest.raises(ValueError, match="'bogus' is not a recognized mass, volume or count unit"):
        convert_quantity(1, "bogus", "g")


def test_convert_quantity_unrecognized_to_unit_raises():
    with pytest.raises(ValueError, match="'bogus' is not a recognized mass, volume or count unit"):
        convert_quantity(1, "g", "bogus")


def test_convert_quantity_cross_family_zero_density_raises():
    with pytest.raises(ValueError, match="Ingredient density must be positive"):
        convert_quantity(100, "g", "mL", density=0, density_mass_unit="g", density_volume_unit="mL")


def test_convert_quantity_cross_family_negative_density_raises():
    with pytest.raises(ValueError, match="Ingredient density must be positive"):
        convert_quantity(100, "g", "mL", density=-1, density_mass_unit="g", density_volume_unit="mL")


def test_convert_quantity_negative_qty_raises():
    # Same-family call with no density arguments: the qty < 0 guard fires
    # before any family branching.
    with pytest.raises(ValueError, match="qty must be non-negative"):
        convert_quantity(-1, "kg", "g")


def test_convert_quantity_zero_qty_converts_to_zero():
    # Strict < in the guard: qty == 0 remains valid.
    assert convert_quantity(0, "kg", "g") == 0.0


def test_convert_quantity_nan_qty_raises():
    # NaN compares false against < 0, so the finiteness guard must fire first.
    with pytest.raises(ValueError, match="qty must be a finite number"):
        convert_quantity(math.nan, "kg", "g")


def test_convert_quantity_inf_qty_raises():
    with pytest.raises(ValueError, match="qty must be a finite number"):
        convert_quantity(math.inf, "kg", "g")


def test_convert_quantity_cross_family_nan_density_raises():
    # NaN compares false against <= 0, so the finiteness guard must fire first.
    with pytest.raises(ValueError, match="must be a finite number"):
        convert_quantity(100, "g", "mL", density=math.nan, density_mass_unit="g", density_volume_unit="mL")


def test_convert_quantity_cross_family_inf_density_raises():
    with pytest.raises(ValueError, match="must be a finite number"):
        convert_quantity(100, "g", "mL", density=math.inf, density_mass_unit="g", density_volume_unit="mL")


def test_convert_quantity_cross_family_subnormal_density_raises():
    # 5e-324 is positive but dividing by the gallon factor (3785.41) underflows
    # density_g_per_ml to exactly 0.0 — the derived-density range guard must
    # raise, not ZeroDivisionError.
    with pytest.raises(ValueError, match="out of usable range"):
        convert_quantity(100, "g", "mL", density=5e-324, density_mass_unit="g", density_volume_unit="gal")


def test_convert_quantity_cross_family_surviving_subnormal_density_overflow_raises():
    # 5e-324 with g/mL leaves density_g_per_ml itself subnormal-but-positive
    # (it survives the derived-density range guard), so the final division
    # overflows to inf — the result-finiteness guard must raise, not return
    # inf and break JSON serialization downstream.
    with pytest.raises(ValueError, match="Conversion result is out of usable range"):
        convert_quantity(100, "g", "mL", density=5e-324, density_mass_unit="g", density_volume_unit="mL")


def test_convert_quantity_same_family_result_overflow_raises():
    # qty is finite and valid on its own, but multiplying by the kg->g factor
    # overflows the float range — the result-finiteness guard covers the
    # same-family arithmetic too.
    with pytest.raises(ValueError, match="Conversion result is out of usable range"):
        convert_quantity(1e308, "kg", "g")


def test_convert_quantity_cross_family_unrecognized_density_mass_unit_raises():
    with pytest.raises(ValueError, match="is not a recognized mass unit"):
        convert_quantity(100, "g", "mL", density=1.0, density_mass_unit="bogus", density_volume_unit="mL")


def test_convert_quantity_cross_family_unrecognized_density_volume_unit_raises():
    with pytest.raises(ValueError, match="is not a recognized volume or count unit"):
        convert_quantity(100, "g", "mL", density=1.0, density_mass_unit="g", density_volume_unit="bogus")


# A per-`ea` density (F31): 50 g of egg per `ea`, stored by putting `ea` in the
# Ingredient's volumeUnit.
EGG = dict(density=50, density_mass_unit="g", density_volume_unit="ea")


def test_convert_quantity_x_to_grams_via_per_each_density():
    assert convert_quantity(3, "x", "g", **EGG) == pytest.approx(150)


def test_convert_quantity_each_to_grams_via_per_each_density():
    assert convert_quantity(12, "ea", "g", **EGG) == pytest.approx(600)


def test_convert_quantity_grams_to_each_via_per_each_density():
    assert convert_quantity(100, "g", "ea", **EGG) == pytest.approx(2)


def test_convert_quantity_each_to_kilograms_scales():
    assert convert_quantity(12, "ea", "kg", **EGG) == pytest.approx(0.6)
    # The same per-`ea` density expressed in kg gives the same mass.
    assert convert_quantity(
        12, "ea", "g", density=0.05, density_mass_unit="kg", density_volume_unit="ea"
    ) == pytest.approx(600)


def test_convert_quantity_x_and_each_are_the_same_unit():
    assert convert_quantity(4, "x", "ea") == 4
    assert convert_quantity(4, "ea", "x") == 4


def test_convert_quantity_each_to_volume_raises():
    with pytest.raises(ValueError, match=r"Count units \(x\) do not convert to volume units"):
        convert_quantity(1, "ea", "cup", **EGG)


def test_convert_quantity_volume_to_each_raises():
    with pytest.raises(ValueError, match=r"Count units \(x\) do not convert to volume units"):
        convert_quantity(1, "cup", "x", **EGG)


def test_convert_quantity_each_to_mass_without_density_raises():
    with pytest.raises(ValueError, match="Cross-family conversion requires ingredient density"):
        convert_quantity(1, "ea", "g")


def test_convert_quantity_each_to_mass_with_per_volume_density_raises():
    with pytest.raises(ValueError, match=r"requires a per-x ingredient density"):
        convert_quantity(1, "ea", "g", density=1, density_mass_unit="g", density_volume_unit="mL")


def test_convert_quantity_mass_to_volume_with_per_each_density_raises():
    with pytest.raises(ValueError, match=r"density is per x"):
        convert_quantity(100, "g", "cup", **EGG)


def test_convert_quantity_per_each_density_overflow_raises():
    # 1e308 kg per `ea` overflows grams_per_each to inf; the per-`ea` range guard
    # must raise rather than let the conversion run.
    with pytest.raises(ValueError, match="Ingredient density is out of usable range"):
        convert_quantity(1, "ea", "g", density=1e308, density_mass_unit="kg", density_volume_unit="ea")


def test_normalize_unit_maps_x_to_each():
    assert normalize_unit("x") == "ea"
    assert normalize_unit("cup") == "cup"


def test_convert_mass_to_count_with_per_volume_density_raises():
    with pytest.raises(ValueError, match=r"requires a per-x ingredient density"):
        convert_quantity(100, "g", "ea", density=1, density_mass_unit="g", density_volume_unit="mL")


def test_convert_count_to_volume_message_names_the_units():
    with pytest.raises(ValueError) as exc_info:
        convert_quantity(1, "ea", "cup")
    assert str(exc_info.value) == (
        "Cannot convert x to cup: Count units (x) do not convert to volume units"
    )


def test_convert_mass_to_volume_with_per_each_density_message_names_the_units():
    with pytest.raises(ValueError) as exc_info:
        convert_quantity(100, "g", "cup", density=50, density_mass_unit="g", density_volume_unit="ea")
    assert str(exc_info.value) == (
        "Cannot convert g to cup: This ingredient's density is per x, "
        "so it cannot convert between mass and volume"
    )


def test_convert_mass_to_count_with_per_volume_density_message_names_the_units():
    with pytest.raises(ValueError) as exc_info:
        convert_quantity(100, "g", "ea", density=1, density_mass_unit="g", density_volume_unit="mL")
    assert str(exc_info.value) == (
        "Cannot convert g to x: Converting between mass and count (x) "
        "requires a per-x ingredient density"
    )


@pytest.mark.parametrize(
    ("unit", "family"),
    [("g", "mass"), ("cup", "volume"), ("ea", "count"), ("x", "count")],
)
def test_unit_family_returns_family_of_recognized_unit(unit: str, family: str):
    assert unit_family(unit) == family


def test_unit_family_unrecognized_unit_raises():
    with pytest.raises(ValueError, match="'box' is not a recognized mass, volume or count unit"):
        unit_family("box")
