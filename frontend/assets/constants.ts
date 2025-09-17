export const daysOfWeek: string[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const mealsOfDay: string[] = ['Breakfast', 'Lunch', 'Dinner'];
// export const mealKinds: string[] = ['Dairy', 'Meat', 'Vegetable', 'Other'];
// export const massUnits: Tuple[] = [('kg', 1), ('g', 1000),('lbm', 2.2), ('ozm', 35.2), ('x', 0)] as const;
export const massUnits: string[] = ['kg', 'g', 'lbm', 'ozm', 'x'] as const;
export const massConversion: number[] = [1, 1000, 2.2, 35.2, 0] as const;
export const volumeUnits: string[] = ['gal', 'cup', 'fl oz', 'tbsp', 'tsp', 'cm^3', 'mL', 'ea'] as const;
export const units: string[] = [...massUnits, ...volumeUnits] as const;
export const volumeConversion: number[] = [1, 16, 128, 256, 768, 200, 200, 0] as const;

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