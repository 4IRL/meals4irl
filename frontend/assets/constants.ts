export const daysOfWeek: string[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const mealsOfDay: string[] = ['Breakfast', 'Lunch', 'Dinner'];
// export const mealKinds: string[] = ['Dairy', 'Meat', 'Vegetable', 'Other'];
// Unit vocabularies mirror backend/enums.py (massUnitsEnum / volumeUnitsEnum /
// countUnitsEnum + packagingUnitsEnum). No `: string[]` annotations — the `as const` literal tuples
// are what let MealPlanTypes.ts derive closed literal unions from them.
// 'x' is a display-only pseudo-unit for RecipeIngredientLink.unit rendering; it
// is not part of the backend vocabulary and is excluded via massUnitsWithoutX
// below.
export const massUnits = ['kg', 'g', 'lbm', 'ozm', 'x'] as const;
export const volumeUnits = ['gal', 'cup', 'fl oz', 'tbsp', 'tsp', 'cm³', 'mL', 'L', 'qt', 'pt'] as const;
// Counted unit + non-measurement packaging descriptors — mirrors backend countUnitsEnum + packagingUnitsEnum.
export const packagingUnits = ['ea', 'jar', 'box', 'bag', 'can', 'bottle', 'carton', 'pkg'] as const;
// massUnits minus the display-only 'x': the measurement-only mass vocabulary,
// shared by containerUnitOptions, IngredientUnitConverter's target list and
// MealPlanTypes' IngredientMassUnit (the Ingredient.massUnit vocabulary).
// The explicit type-predicate filter (not a plain boolean callback) keeps the
// 'x'-exclusion part of the derived literal-union type — a plain callback's
// inferred predicate could silently regress under compiler changes.
export const massUnitsWithoutX = massUnits.filter(
    (unit): unit is Exclude<typeof massUnits[number], 'x'> => unit !== 'x'
);
// The containerUnit vocabulary: everything except the display-only 'x'.
export const containerUnitOptions = [
    ...massUnitsWithoutX,
    ...volumeUnits,
    ...packagingUnits
] as const;

// Meal type colors
export const mealCategoryColors: Record<string, string> = {
    dairy: '#477eee',
    meat: 'bg-red-500',
    veg: 'bg-green-400',
    other: 'bg-purple-500',
    empty: 'bg-gray-700'
};

export const undefinedRecipeKindColor = '#374151';