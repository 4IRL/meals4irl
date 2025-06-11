import { massUnits, volumeUnits } from '../assets/constants.ts';

type MassUnit = typeof massUnits[number];
type VolumeUnit = typeof volumeUnits[number];
export type DensityUnit = `${MassUnit}/${VolumeUnit}`;

// Ingredient 
// |-PantryIngredient
// ||-GroceryIngredient
// |-MealIngredient

// Ingredient is the most general component.
// PantryIngredients are containerized, purchaseable qtys of Ingredients
// MealIngredients are specific, small qtys of Ingredients used in Meals
// GroceryIngredients are autopopulated (and manually amendable) by cross-referencing the MealPlan MealIngredients with PantryIngredients. 
// // e.g. if a Meal in MealPlan needs MealIngredient "2 tbsp butter", and PantryIngrdients contains >= "28.25 g butter", "4x 113 g butter" is not added to GroceryIngredients
// // e.g. if a Meal in MealPlan needs MealIngredient "2 cups flour, all-purpose", and PantryIngrdients contains < "28.25 g butter", "4x 113 g butter" is not added to GroceryIngredients
// // e.g. if "1x 100g chocolate, melting" is not in a Meal in MealPlan, user should be able to manually add it to GroceryIngredients. Should appear as a suggest from substring search

// "{name}',' {qualifier[i]},...
// {density}{unit}"
// Ex. butter, unsalted, Kerrygold
// 113 g / 8 tbsp --> {density = 113/8}{unit = g/tbsp}
export interface Ingredient {
    id: number;
    name: string;
    qualifiers: string[];
    density: number;
    densityUnit: string;
}

// "{containerQty}'x' {qty}{unit} {Ingredient.name}',' {Ingredient.qualifier[i]},...""
// Ex. 1.75x 16 oz seed, flax, ground
export interface PantryIngredient {
    ingredient: Ingredient;
    qty: number;
    containerQty: number;
    unit: MassUnit | VolumeUnit;
}

// Legacy PantryIngredient
export interface InventoryItem {
    id: number;
    name: string;
    quantity: string;
    expiryDate: string;
    category: string;
}

// Legacy. No replacement yet. Should probably end up being an array subset of Pantry 
export interface GroceryItem {
    id: number;
    name: string;
    quantity: string;
    category: string;
    urgency: 'low' | 'medium' | 'high';
}

// "{qty}{unit} {Ingredient.name}',' {Ingredient.qualifier[i]},...
// Ex. 2 cups flour, all-purpose
export interface MealIngredient {
    ingredient: Ingredient;
    qty: number;
    unit: MassUnit | VolumeUnit;
}

export interface Meal {
    id: number;
    title: string;
    type: 'dairy' | 'meat' | 'veg' | 'other';
    lastAssigned: string;
    notes?: string;
    tags?: string[];
    ingredients: MealIngredient[];
    instructions: string[];
}
