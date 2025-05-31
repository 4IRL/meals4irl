interface Meal {
    id: number;
    title: string;
    type: 'dairy' | 'meat' | 'veg' | 'other';
    lastAssigned: string;
    description: string;
    ingredients: string[];
    instructions: string[];
}

interface CellPosition {
    day: string;
    mealType: string;
}

interface MealPlanMap {
    [key: string]: Meal;
}

interface HiddenColumnsState {
    days: boolean;
    Breakfast: boolean;
    Lunch: boolean;
    Dinner: boolean;
    [key: string]: boolean;
}

interface ColumnInfo {
    id: string;
    label: string;
    hidden: boolean;
}

interface InventoryItem {
    id: number;
    name: string;
    quantity: string;
    expiryDate: string;
    category: string;
}

interface GroceryItem {
    id: number;
    name: string;
    quantity: string;
    category: string;
    urgency: 'low' | 'medium' | 'high';
}