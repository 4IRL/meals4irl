"""Unit/density enums for ingredient & product validation.

`Ingredient.massUnit`/`Ingredient.volumeUnit` and `Product.containerUnit`
are enum-typed — wired in `models/ingredient.py` and `models/product.py` via
values-stored SQLAlchemy Enum columns (persisting member *values* like
``'g'``/``'fl oz'``, not member names), with legacy live rows normalized by
``scripts/migrate_unit_strings.py``. Quantity conversion between these units
lives in ``services/unit_conversion.py``.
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


class countUnitsEnum(str, Enum):
    """Units for individually counted things (eggs, lemons, garlic).

    `ea` is a count unit that converts to no volume unit, only to mass through
    an Ingredient's mass-per-`ea` density (e.g. egg 50 g/`ea`). Recipes store
    and display it as `x`.
    """
    EACH = "ea"


def generate_density_enum() -> type[Enum]:
    enum_members = {
        f"{mass.name}_PER_{volume.name}": f"{mass.value}/{volume.value}"
        for mass in massUnitsEnum
        for volume in [*volumeUnitsEnum, *countUnitsEnum]
    }
    return Enum("densityUnitsEnum", enum_members, type=str)


densityUnitsEnum = generate_density_enum()


# containerUnit vocabulary for Product: a Product is sized in a measure
# (mass/volume) or a count (`ea`). Packaging descriptors (jar, box, …) were
# removed by F31: they have no mass, volume or count equivalent to convert to.
# PascalCase is intentional — this is a Union type alias, not an Enum class, so it
# follows the codebase's type-alias precedent (InstructionSegment in
# models/recipe_instruction_segments.py), not this module's enum-class naming.
ContainerUnit = massUnitsEnum | volumeUnitsEnum | countUnitsEnum

# Units a grocery ingredient line may carry (F11): measures plus a count.
# PascalCase type alias, like ContainerUnit.
IngredientLineUnit = massUnitsEnum | volumeUnitsEnum | countUnitsEnum


class grocerySourceEnum(str, Enum):
    """Who owns a grocery line's quantity (F11): `generated` lines may be
    rewritten by generation (F12); `manual` lines (user-created or
    user-adjusted) never are."""
    GENERATED = "generated"
    MANUAL = "manual"


def unit_value(unit: str | Enum | None) -> str | None:
    """Return a unit column's plain value string, whichever way it read back.

    A column built from one enum (``Ingredient.massUnit``) reads back an enum
    member, while a column built from several (``Ingredient.volumeUnit``,
    ``Product.containerUnit``, ``GroceryListItem.unit``) reads back a plain
    string. This returns ``'g'`` for both ``massUnitsEnum.GRAMS`` and ``'g'``,
    and ``None`` for ``None``. The ``Enum`` check comes first because the unit
    enums subclass ``str``.
    """
    if unit is None:
        return None
    if isinstance(unit, Enum):
        return unit.value
    return unit



# function generateDensityUnits(): DensityUnit[] {
#     return massUnits.flatMap(m => volumeUnits.map(v => `${m}/${v}` as DensityUnit));
# }

# # // Every allowable density unit permutation
# const densityUnits = generateDensityUnits();