"""Unit/density enums for ingredient & pantry validation.

`Ingredient.massUnit`/`Ingredient.volumeUnit` and `PantryItem`/`Product.containerUnit`
are now enum-typed — wired in `models/ingredient.py`, `models/pantry.py`, and
`models/product.py` via values-stored SQLAlchemy Enum columns (persisting member
*values* like ``'g'``/``'jar'``, not member names), with legacy live rows
normalized by ``scripts/migrate_unit_strings.py``. Density-based conversion math
(e.g. 1 egg = ~50 g) remains deferred to upcoming steps of
``plans/units/unit-conversion-service.md``; the natural anchor point is a
conversion layer in the ingredients router for `qty` math.
"""
from enum import Enum

# import { DensityUnit } from './frontend/types/MealTypes.ts';
# import { massUnits, volumeUnits, daysOfWeek, mealsOfDay } from './assets/constants.ts';

class massUnitsEnum(str, Enum):
    GRAMS = "g"
    KILOGRAMS = "kg"
    POUNDS = "lbm"
    OUNCES = "ozm"


class volumeUnitsEnum(str, Enum):
    MILLILITERS = "mL"
    LITERS = "L"
    CUBIC_CENTIMETERS = "cm³"
    GALLON = "gal"
    QUART = "qt"
    PINT = "pt"
    CUP = "cup"
    OUNCES = "fl oz"
    TABLESPOON = "tbsp"
    TEASPOON = "tsp"


def generate_density_enum() -> type[Enum]:
    enum_members = {
        f"{mass.name}_PER_{volume.name}": f"{mass.value}/{volume.value}"
        for mass in massUnitsEnum
        for volume in volumeUnitsEnum
    }
    return Enum("densityUnitsEnum", enum_members, type=str)


densityUnitsEnum = generate_density_enum()


class eachUnitsEnum(str, Enum):
    """Units for things counted rather than measured.

    Covers two related cases:
    - Individually-counted ingredients (``EACH``): eggs, apples, garlic — where a
      future conversion to mass/volume units (e.g. 1 ea = 50g = 60mL) may be
      accomplished via density math; that wiring remains deferred (see
      test_deferred_features.py) since it is a relatively rare use case.
    - Non-measurement packaging descriptors for `PantryItem`/`Product.containerUnit`
      (``JAR``/``BOX``/``BAG``/``CAN``/``BOTTLE``/``CARTON``/``PKG``): the container a
      pantry item or product comes in, when it isn't described by a mass/volume
      measure.

    Conflating the two is safe only while this enum types container columns.
    Do NOT wire this enum onto an Ingredient field when 'each'-based conversion
    lands: that would make packaging descriptors (``'jar'``, ``'box'``, ...)
    spuriously valid ingredient units. Split it first — a narrow counted-units
    enum (``EACH`` only) plus a packaging enum — or type the Ingredient-side
    field against an explicit ``EACH``-only subset (2026-09-03 push review).
    """
    EACH = "ea"
    JAR = "jar"
    BOX = "box"
    BAG = "bag"
    CAN = "can"
    BOTTLE = "bottle"
    CARTON = "carton"
    PKG = "pkg"


# Shared containerUnit vocabulary for PantryItem/Product: a container is described
# either by a measure (mass/volume) or by a packaging/count descriptor.
# PascalCase is intentional — this is a Union type alias, not an Enum class, so it
# follows the codebase's type-alias precedent (InstructionSegment in
# models/recipe_instruction_segments.py), not this module's enum-class naming.
ContainerUnit = massUnitsEnum | volumeUnitsEnum | eachUnitsEnum



# function generateDensityUnits(): DensityUnit[] {
#     return massUnits.flatMap(m => volumeUnits.map(v => `${m}/${v}` as DensityUnit));
# }

# # // Every allowable density unit permutation
# const densityUnits = generateDensityUnits();