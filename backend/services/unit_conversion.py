"""SI-consistent unit conversion math for `Ingredient` quantities.

Units fall into three families: mass, volume and count (``ea``, the only
count unit). A recipe stores ``x`` for ``ea``; ``normalize_unit`` maps the
alias, so ``x`` and ``ea`` are the same unit everywhere in this module.

Same-family conversions go through a shared base unit — grams for mass,
milliliters for volume; count to count is the identity. Cross-family
conversions are bridged through the ingredient's own ``density``, interpreted
in the ingredient's *own* recorded ``massUnit``/``volumeUnit`` pair. That pair
is either mass-per-volume (bridging mass <-> volume only) or mass-per-``ea``
(bridging mass <-> count only). Count <-> volume never converts.

Guard ordering is deliberate: the ``math.isfinite(qty)`` guard runs first
(NaN compares false against ``<``, so finiteness must be checked before
negativity), then the ``qty < 0`` guard, before any family branching (a
negative quantity is meaningless for either kind of conversion; strict ``<``
keeps ``qty == 0`` valid — it converts to ``0.0``).
The ``density <= 0`` guard runs only inside the cross-family branch, where the
derived-density division makes it matter: ``density == 0`` would raise an
unhandled ``ZeroDivisionError`` and ``density < 0`` would silently produce a
negative, physically-meaningless result.
"""

import math
from enum import Enum
from typing import Literal

from enums import countUnitsEnum, massUnitsEnum, unit_value, volumeUnitsEnum

# Recipes store ``x`` for a count; it is the same unit as ``ea``.
UNIT_ALIASES: dict[str, str] = {"x": countUnitsEnum.EACH.value}

MASS_TO_GRAMS: dict[massUnitsEnum, float] = {
    massUnitsEnum.GRAMS: 1.0,
    massUnitsEnum.KILOGRAMS: 1000.0,
    massUnitsEnum.POUNDS: 453.592,
    massUnitsEnum.OUNCES: 28.3495,
}

# volumeUnitsEnum.OUNCES is "fl oz" — a different enum class from
# massUnitsEnum.OUNCES ("ozm"), despite the shared member name.
VOLUME_TO_ML: dict[volumeUnitsEnum, float] = {
    volumeUnitsEnum.MILLILITERS: 1.0,
    volumeUnitsEnum.LITERS: 1000.0,
    volumeUnitsEnum.CUBIC_CENTIMETERS: 1.0,
    volumeUnitsEnum.GALLON: 3785.41,
    volumeUnitsEnum.QUART: 946.353,
    volumeUnitsEnum.PINT: 473.176,
    volumeUnitsEnum.CUP: 236.588,
    volumeUnitsEnum.OUNCES: 29.5735,
    volumeUnitsEnum.TABLESPOON: 14.7868,
    volumeUnitsEnum.TEASPOON: 4.92892,
}


def _finite_result(result: float) -> float:
    """Guard the final conversion arithmetic against float overflow.

    An extreme (but individually-valid) qty/factor/density combination can
    overflow the final multiplication or division to ``inf`` — e.g. a positive
    subnormal density like 5e-324 g/mL survives the derived-density range guard
    yet makes the closing division overflow. A non-finite result would break
    JSON serialization at the endpoint, so it raises here instead.
    """
    if not math.isfinite(result):
        raise ValueError("Conversion result is out of usable range")
    return result


def normalize_unit(unit: str) -> str:
    """Map a unit alias to its canonical value (``x`` -> ``ea``); leave others unchanged.

    Recipes store ``x`` for ``ea``. F12 calls this before writing a grocery
    line unit, so ``x`` is never stored as an ``IngredientLineUnit``.
    """
    return UNIT_ALIASES.get(unit, unit)


def _display_unit(unit: str | Enum) -> str:
    """Return a unit as the user sees it: its canonical value, with ``ea`` shown as ``x``."""
    plain_unit = unit_value(unit)
    assert plain_unit is not None  # `unit` is never None, so neither is its value
    canonical_unit = normalize_unit(plain_unit)
    return "x" if canonical_unit == countUnitsEnum.EACH.value else canonical_unit


def _resolve(unit: str) -> tuple[str, massUnitsEnum | volumeUnitsEnum | countUnitsEnum]:
    """Return ``("mass" | "volume" | "count", parsed enum member)`` for a recognized unit value.

    The unit is first passed through ``normalize_unit`` (so ``x`` resolves as
    ``ea``). Resolution goes through the enum constructors (by value), so any
    string matching a `massUnitsEnum`/`volumeUnitsEnum`/`countUnitsEnum`
    member value is recognized.
    The parsed member is returned alongside the family tag so callers index
    ``MASS_TO_GRAMS``/``VOLUME_TO_ML`` directly instead of re-parsing the raw
    string at each use site. A plain string family tag is sufficient — nothing
    outside this module needs the family as a typed value.
    """
    canonical_unit = normalize_unit(unit)
    try:
        mass_member = massUnitsEnum(canonical_unit)
    except ValueError:
        pass
    else:
        if mass_member in MASS_TO_GRAMS:
            return "mass", mass_member
    try:
        volume_member = volumeUnitsEnum(canonical_unit)
    except ValueError:
        pass
    else:
        if volume_member in VOLUME_TO_ML:
            return "volume", volume_member
    try:
        return "count", countUnitsEnum(canonical_unit)
    except ValueError:
        raise ValueError(f"'{unit}' is not a recognized mass, volume or count unit") from None


def unit_family(unit: str) -> Literal["mass", "volume", "count"]:
    """Return the family of a recognized unit (``x`` and ``ea`` are ``"count"``).

    Raises ``ValueError`` for an unrecognized unit.
    """
    return _resolve(unit)[0]


def convert_quantity(
    qty: float,
    from_unit: str,
    to_unit: str,
    *,
    density: float | None = None,
    density_mass_unit: str | None = None,
    density_volume_unit: str | None = None,
) -> float:
    """Convert ``qty`` from ``from_unit`` to ``to_unit``.

    Units are mass, volume or count (``ea``, with ``x`` as its alias).
    Same-family conversions need no density arguments. Cross-family
    conversions require all three ``density*`` keyword arguments, sourced
    from the Ingredient's ``density``/``massUnit``/``volumeUnit`` fields. A
    per-volume density bridges mass <-> volume only; a per-``ea`` density
    (``volumeUnit`` ``ea``) bridges mass <-> count only. Count <-> volume
    never converts.

    Raises ``ValueError`` for a non-finite or negative ``qty``, an
    unrecognized unit, a count <-> volume pair, a cross-family call missing
    any density argument, a non-finite or non-positive density, an
    unrecognized ``density_mass_unit``/``density_volume_unit``, a density
    whose kind (per volume or per ``ea``) cannot bridge the pair, or a
    conversion whose result overflows the float range (see
    ``_finite_result``).
    """
    if not math.isfinite(qty):
        raise ValueError(f"qty must be a finite number, got {qty}")
    if qty < 0:
        raise ValueError(f"qty must be non-negative, got {qty}")

    # from_unit is resolved first, so an unrecognized-but-equal pair raises
    # rather than passing through.
    from_family, from_member = _resolve(from_unit)
    to_family, to_member = _resolve(to_unit)
    if from_member == to_member:
        return qty

    if from_family == to_family:
        # `ea` is the only count unit, so a count pair returned above; a second
        # count unit would need its own factor table here.
        if from_family == "mass":
            return _finite_result(qty * MASS_TO_GRAMS[from_member] / MASS_TO_GRAMS[to_member])
        return _finite_result(qty * VOLUME_TO_ML[from_member] / VOLUME_TO_ML[to_member])

    # Prefix for the count-path messages, which name the units the user asked about.
    conversion_prefix = f"Cannot convert {_display_unit(from_unit)} to {_display_unit(to_unit)}: "

    # No density can bridge a count and a volume.
    if {from_family, to_family} == {"count", "volume"}:
        raise ValueError(
            f"{conversion_prefix}Count units (x) do not convert to volume units"
        )

    # Cross-family: bridge through the ingredient's density (mass-per-volume
    # or mass-per-`ea`, in the ingredient's own recorded massUnit/volumeUnit pair).
    for parameter_value, ingredient_field in (
        (density, "density"),
        (density_mass_unit, "massUnit"),
        (density_volume_unit, "volumeUnit"),
    ):
        if parameter_value is None:
            # Deliberately caller-facing Ingredient field names (not this
            # function's parameter names), so the endpoint's 400 detail is a
            # pure str(exc) pass-through with no message translation.
            raise ValueError(f"Cross-family conversion requires ingredient {ingredient_field}")

    if not math.isfinite(density):
        raise ValueError(f"Ingredient density must be a finite number, got {density}")
    if density <= 0:
        raise ValueError(f"Ingredient density must be positive, got {density}")

    try:
        density_mass_member = massUnitsEnum(density_mass_unit)
    except ValueError:
        raise ValueError(f"'{density_mass_unit}' is not a recognized mass unit") from None
    density_volume_member: volumeUnitsEnum | countUnitsEnum
    try:
        density_volume_member = volumeUnitsEnum(density_volume_unit)
    except ValueError:
        try:
            density_volume_member = countUnitsEnum(density_volume_unit)
        except ValueError:
            raise ValueError(
                f"'{density_volume_unit}' is not a recognized volume or count unit"
            ) from None

    if density_volume_member is countUnitsEnum.EACH:
        # Per-`ea` density: bridges mass <-> count only.
        if "count" not in (from_family, to_family):
            raise ValueError(
                f"{conversion_prefix}This ingredient's density is per x, "
                "so it cannot convert between mass and volume"
            )
        grams_per_each = density * MASS_TO_GRAMS[density_mass_member]
        if not math.isfinite(grams_per_each) or grams_per_each <= 0.0:
            raise ValueError(f"Ingredient density is out of usable range, got {density}")
        if from_family == "count":
            return _finite_result(qty * grams_per_each / MASS_TO_GRAMS[to_member])
        return _finite_result(qty * MASS_TO_GRAMS[from_member] / grams_per_each)

    if "count" in (from_family, to_family):
        raise ValueError(
            f"{conversion_prefix}Converting between mass and count (x) "
            "requires a per-x ingredient density"
        )

    density_g_per_ml = (
        density
        * MASS_TO_GRAMS[density_mass_member]
        / VOLUME_TO_ML[density_volume_member]
    )
    # Catches float underflow/overflow of the derived g/mL density (e.g. a
    # subnormal density underflowing to 0.0, or an enormous one overflowing).
    if not math.isfinite(density_g_per_ml) or density_g_per_ml <= 0.0:
        raise ValueError(f"Ingredient density is out of usable range, got {density}")
    if from_family == "mass":
        return _finite_result(
            (qty * MASS_TO_GRAMS[from_member] / density_g_per_ml) / VOLUME_TO_ML[to_member]
        )
    return _finite_result(
        (qty * VOLUME_TO_ML[from_member] * density_g_per_ml) / MASS_TO_GRAMS[to_member]
    )
