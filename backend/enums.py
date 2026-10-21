"""Unit/density enums for ingredient & product validation.

`Ingredient.massUnit`/`Ingredient.volumeUnit` and `Product.containerUnit`
are now enum-typed — wired in `models/ingredient.py` and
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


class countUnitsEnum(str, Enum):
    """Units for individually counted things (eggs, lemons, garlic).

    Safe on ingredient-side fields; each-to-mass/volume conversion stays
    deferred (test_deferred_features.py).
    """
    EACH = "ea"


class packagingUnitsEnum(str, Enum):
    """Non-measurement packaging descriptors for `Product.containerUnit`.

    The container a product comes in when no mass/volume measure describes it.
    Never wire onto an Ingredient-side field: 'jar' or 'box' are not ingredient
    units (split out of the former each-units enum, F11).
    """
    JAR = "jar"
    BOX = "box"
    BAG = "bag"
    CAN = "can"
    BOTTLE = "bottle"
    CARTON = "carton"
    PKG = "pkg"


# containerUnit vocabulary for Product: a container is described
# either by a measure (mass/volume), a count, or a packaging descriptor.
# PascalCase is intentional — this is a Union type alias, not an Enum class, so it
# follows the codebase's type-alias precedent (InstructionSegment in
# models/recipe_instruction_segments.py), not this module's enum-class naming.
ContainerUnit = massUnitsEnum | volumeUnitsEnum | countUnitsEnum | packagingUnitsEnum

# Units a grocery ingredient line may carry (F11): measures plus a count, never
# packaging. PascalCase type alias, like ContainerUnit.
IngredientLineUnit = massUnitsEnum | volumeUnitsEnum | countUnitsEnum


class grocerySourceEnum(str, Enum):
    """Who owns a grocery line's quantity (F11): `generated` lines may be
    rewritten by generation (F12); `manual` lines (user-created or
    user-adjusted) never are."""
    GENERATED = "generated"
    MANUAL = "manual"



# function generateDensityUnits(): DensityUnit[] {
#     return massUnits.flatMap(m => volumeUnits.map(v => `${m}/${v}` as DensityUnit));
# }

# # // Every allowable density unit permutation
# const densityUnits = generateDensityUnits();