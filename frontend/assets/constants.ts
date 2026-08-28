export const daysOfWeek: string[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const mealsOfDay: string[] = ['Breakfast', 'Lunch', 'Dinner'];
// export const mealKinds: string[] = ['Dairy', 'Meat', 'Vegetable', 'Other'];
// Unit vocabularies mirror backend/enums.py (massUnitsEnum / volumeUnitsEnum /
// eachUnitsEnum). No `: string[]` annotations — the `as const` literal tuples
// are what let MealPlanTypes.ts derive closed literal unions from them.
// 'x' is a display-only pseudo-unit for RecipeIngredientLink.unit rendering; it
// is not part of the backend vocabulary and is filtered out of
// containerUnitOptions below.
export const massUnits = ['kg', 'g', 'lbm', 'ozm', 'x'] as const;
export const volumeUnits = ['gal', 'cup', 'fl oz', 'tbsp', 'tsp', 'cm³', 'mL', 'L', 'qt', 'pt'] as const;
// Non-measurement packaging descriptors — mirrors backend eachUnitsEnum.
export const packagingUnits = ['ea', 'jar', 'box', 'bag', 'can', 'bottle', 'carton', 'pkg'] as const;
export const units: string[] = [...massUnits, ...volumeUnits, ...packagingUnits];
// The containerUnit vocabulary: everything except the display-only 'x'.
// The explicit type-predicate filter (not a plain boolean callback) keeps the
// 'x'-exclusion part of the derived literal-union type — a plain callback's
// inferred predicate could silently regress under compiler changes.
export const containerUnitOptions = [
    ...massUnits.filter((unit): unit is Exclude<typeof massUnits[number], 'x'> => unit !== 'x'),
    ...volumeUnits,
    ...packagingUnits
] as const;

// Dead legacy client-side conversion tables (not SI-consistent). Their sole
// remaining importer, IngredientUnitConverter.tsx, is rewired to the backend
// /convert endpoint in the unit-conversion-service plan's Step 7, which deletes
// these Records in the same pass.
export const massUnitConversion: Record<string, number> = {
    'kg': 1,
    'g': 1000,
    'lbm': 2.2,
    'ozm': 35.2,
    'x': 0
};
export const volumeUnitConversion: Record<string, number> = {
    'gal': 1,
    'cup': 16,
    'fl oz': 128,
    'tbsp': 256,
    'tsp': 768,
    'cm^3': 200,
    'mL': 200,
    'ea': 0
};

// Meal type colors
export const mealCategoryColors: Record<string, string> = {
    dairy: '#477eee',
    meat: 'bg-red-500',
    veg: 'bg-green-400',
    other: 'bg-purple-500',
    empty: 'bg-gray-700'
};

export const undefinedRecipeKindColor = '#374151';