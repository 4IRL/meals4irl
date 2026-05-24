"""Placeholder unit/density enums for future ingredient & pantry validation.

Not wired into the runtime yet — `Ingredient.massUnit`, `Ingredient.volumeUnit`,
`PantryItem.containerUnit`, etc. are still typed as plain `str | None`. These
enums encode the allowed values we intend to enforce once unit normalization
and density-based conversion (e.g. 1 egg = ~50 g) are implemented. The previous
consumer (`models/auxiliary.py`) was removed during the backend consolidation.

When wiring this up, the natural anchor points are the *Unit fields in
`models/ingredient.py` and `models/pantry.py`, plus a conversion layer in the
ingredients router for `qty` math.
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
    # This enum is a placeholder for items that are counted individually. This functionality may be accomplished using other means since it is a relatively rare use case.
    # This enum is used for items that are counted individually
    # There should be a conversion to mass units or volume units, then use density to convert to other units.
    # e.g. eggs (1 ea = 50g = 60mL), apples (1 ea = 200g), garlic (1 ea = 5g), etc.
    EACH = "ea"



# function generateDensityUnits(): DensityUnit[] {
#     return massUnits.flatMap(m => volumeUnits.map(v => `${m}/${v}` as DensityUnit));
# }

# # // Every allowable density unit permutation
# const densityUnits = generateDensityUnits();