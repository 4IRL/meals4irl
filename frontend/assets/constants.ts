export const daysOfWeek: string[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const mealsOfDay: string[] = ['Breakfast', 'Lunch', 'Dinner'];
// export const mealKinds: string[] = ['Dairy', 'Meat', 'Vegetable', 'Other'];
// Unit vocabularies mirror backend/enums.py (massUnitsEnum / volumeUnitsEnum /
// countUnitsEnum). No `: string[]` annotations — the `as const` literal tuples
// are what let MealPlanTypes.ts derive closed literal unions from them.
// 'x' is the display and alias form of the count unit 'ea' (see unitLabel).
// The conversion endpoint accepts it, it is never stored, and it is excluded
// from massUnitsWithoutX below.
export const massUnits = ['kg', 'g', 'lbm', 'ozm', 'x'] as const;
export const volumeUnits = ['gal', 'cup', 'fl oz', 'tbsp', 'tsp', 'cm³', 'mL', 'L', 'qt', 'pt'] as const;
// Mirrors backend countUnitsEnum; shown as 'x' (see unitLabel).
export const countUnits = ['ea'] as const;
// massUnits minus the display-only 'x': the measurement-only mass vocabulary,
// shared by containerUnitOptions, IngredientUnitConverter's target list and
// MealPlanTypes' IngredientMassUnit (the Ingredient.massUnit vocabulary).
// The explicit type-predicate filter (not a plain boolean callback) keeps the
// 'x'-exclusion part of the derived literal-union type — a plain callback's
// inferred predicate could silently regress under compiler changes.
export const massUnitsWithoutX = massUnits.filter(
    (unit): unit is Exclude<typeof massUnits[number], 'x'> => unit !== 'x'
);
// The containerUnit vocabulary: mass, volume and the count unit 'ea' (no
// display-only 'x', no packaging descriptors).
export const containerUnitOptions = [
    ...massUnitsWithoutX,
    ...volumeUnits,
    ...countUnits
] as const;
// The grocery line unit vocabulary: mirrors backend IngredientLineUnit (mass |
// volume | 'ea', never packaging). It is the same vocabulary as a product's
// container unit, so it aliases containerUnitOptions and the two cannot drift.
export const ingredientLineUnitOptions = containerUnitOptions;
// The density denominator vocabulary (Ingredient.volumeUnit): a volume unit, or
// 'ea' for a mass-per-each density.
export const ingredientVolumeUnitOptions = [...volumeUnits, ...countUnits] as const;

// Meal type colors
export const mealCategoryColors: Record<string, string> = {
    dairy: '#477eee',
    meat: 'bg-red-500',
    veg: 'bg-green-400',
    other: 'bg-purple-500',
    empty: 'bg-gray-700'
};

export const undefinedRecipeKindColor = '#374151';