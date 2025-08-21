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
// // e.g. if a Meal in MealPlan needs MealIngredient "2 tbsp butter", and PantryIngrdients contains >= "28.25 g butter", then "4x 113 g butter" is not added to GroceryIngredients
// // e.g. if a Meal in MealPlan needs MealIngredient "2 cups flour, all-purpose", and PantryIngrdients contains < "240 g flour, all-purpose", "1x 5 lbm flour, all-purpose" is not added to GroceryIngredients
// // e.g. if "1x 100g chocolate, melting" is not in a Meal in MealPlan, user should be able to manually add it to GroceryIngredients. Should appear as a suggest from substring search

// "{name}',' {qualifier[i]},...
// {density}{unit}"
// Ex. butter, unsalted, Kerrygold
// 113 g / 8 tbsp --> {density = 113/8}{unit = g/tbsp}
interface IngredientBase {
  id: number;
  name: string;
  qualifiers?: string[] | null; // e.g. unsalted
  density?: number;
  densityUnit?: string;
}
export interface Ingredient extends IngredientBase {

}

// "{qty}{unit} {IngredientBase.name}',' {IngredientBase.qualifiers[i]}, {RecipeIngredient.modifiers[i]},...
// Ex. 3 g ginger, minced
// Ex. 2 cups flour, all-purpose, sifted
export interface RecipeIngredient extends IngredientBase {
  qty: number;
  unit: MassUnit | VolumeUnit;
  order: number;
  modifiers?: string[];
}
export interface RecipeInstruction {
  instruction: string;
  order: number;
  ingredient?: RecipeIngredient;
  notes?: string;
}

export interface Recipe {
  id: number;
  title: string;
  // TODO: Customizable meal types/colors
  kind: string; // meat, milk, fish, veg, vegan, other
  lastAssigned: Date;
  notes?: string;
  tags?: string[];
  recipeIngredients: RecipeIngredient[];
  recipeInstructions: RecipeInstruction[];
}

export interface MealPlan {
  id: number;
  date: Date;
  meal: Recipe;
  user_id: number;
}

// "{containerQty}'x' {qty}{unit} {Ingredient.name}',' {Ingredient.qualifier[i]},...""
// Ex. 1.75x 16 oz seed, flax, ground
interface PantryIngredientBase {
  ingredient: IngredientBase;
  containerQty?: number; // quantity of ingredient per container
  unit?: MassUnit | VolumeUnit;
  brand?: string;
  store?: string;
}

interface PantryIngredientInStock extends PantryIngredientBase {
  qty: number; // quantity of containers
  inStock: true;
  lastStocked: Date;
  expiryDate?: Date;
}

interface PantryIngredientOutOfStock extends PantryIngredientBase {
  qty: 0; // quantity of containers
  inStock: false;
  lastStocked?: never;
  expiryDate?: never;
}

export type PantryIngredient = PantryIngredientInStock | PantryIngredientOutOfStock;

export interface User {
  id: number;
  name: string;
}

// Legacy PantryIngredient
export interface InventoryItem {
  id: number;
  name: string;
  quantity: string;
  expiryDate: Date;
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
