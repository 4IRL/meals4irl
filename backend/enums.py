from enum import Enum

# import { DensityUnit } from './frontend/types/MealTypes.ts';
# import { massUnits, volumeUnits, mealCategoryColors, days, mealCategories } from './assets/constants.ts';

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