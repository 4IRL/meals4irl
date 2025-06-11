export const days: string[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const mealTypes: string[] = ['Breakfast', 'Lunch', 'Dinner'];
export const massUnits = ['g', 'lbm', 'ozm'] as const;
export const volumeUnits = ['cm^3', 'mL', 'gal', 'cup', 'fl oz', 'tbsp', 'tsp', 'ea'] as const;

// Meal type colors
export const mealTypeColors: Record<string, string> = {
    dairy: 'bg-blue-500',
    meat: 'bg-red-500',
    veg: 'bg-green-400',
    other: 'bg-purple-500',
    empty: 'bg-gray-700'
};