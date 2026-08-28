"""Pure-function tests for services/unit_conversion.py.

No client/session fixture needed — matches test_deferred_features.py's
fixture-free enum-shape test style.
"""

import math

import pytest

from services.unit_conversion import convert_quantity


def test_convert_quantity_same_family_mass():
    assert convert_quantity(1, "kg", "g") == 1000.0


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
    # _family(from_unit) validates recognition before the from_unit == to_unit
    # short-circuit returns.
    with pytest.raises(ValueError, match="not a recognized mass or volume unit"):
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
    # to_unit case below, since _family() validates each side via a separate
    # call and the to_unit check is only reached after from_unit passes.
    with pytest.raises(ValueError, match="'bogus' is not a recognized mass or volume unit"):
        convert_quantity(1, "bogus", "g")


def test_convert_quantity_unrecognized_to_unit_raises():
    with pytest.raises(ValueError, match="'bogus' is not a recognized mass or volume unit"):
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
    with pytest.raises(ValueError, match="is not a recognized volume unit"):
        convert_quantity(100, "g", "mL", density=1.0, density_mass_unit="g", density_volume_unit="bogus")
