import { massUnits, volumeUnits } from '../assets/constants.ts';

type MassUnit = typeof massUnits[number];
type VolumeUnit = typeof volumeUnits[number];
export type DensityUnit = `${MassUnit}/${VolumeUnit}`;

// Ingredient 
// |-PantryItem
// ||-GroceryIngredient
// |-MealIngredient

// Ingredient is the most general component.
// PantryItems are containerized, purchaseable qtys of Ingredients
// MealIngredients are specific, small qtys of Ingredients used in Meals
// GroceryIngredients are autopopulated (and manually amendable) by cross-referencing the MealPlan MealIngredients with PantryItems. 
// // e.g. if a Meal in MealPlan needs MealIngredient "2 tbsp butter", and PantryIngrdients contains >= "28.25 g butter", then "4x 113 g butter" is not added to GroceryIngredients
// // e.g. if a Meal in MealPlan needs MealIngredient "2 cups flour, all-purpose", and PantryIngrdients contains < "240 g flour, all-purpose", "1x 5 lbm flour, all-purpose" is not added to GroceryIngredients
// // e.g. if "1x 100g chocolate, melting" is not in a Meal in MealPlan, user should be able to manually add it to GroceryIngredients. Should appear as a suggest from substring search

// "{name}',' {qualifier[i]},...""
// {density}{densityUnit}"
// Ex. "butter, unsalted"
// 113 g / 8 tbsp --> {density = 113/8}{densityUnit = g/tbsp}
interface IngredientBase {
  name: string;
  // TODO: tighten to `qualifiers?: string` to match backend `qualifiers: str | None`.
  // Backend wins by decision (simpler wire shape). Deferred — frontend has multiple
  // array-shaped consumers (`hooks/ingredients.ts` JSON.stringify, `M4I.tsx` .join(),
  // `_Pantry.tsx` .concat(), `IngredientListItem.tsx`/`InstructionsListItem.tsx`
  // .length-style access), the create-pantry modal initializes `qualifiers: undefined`,
  // and `assets/database.ts` seed data is already inconsistent (mixes `string` and
  // `string[]` shapes). Migration needs a dedicated pass to pick a delimiter
  // (e.g. ", ") and update every consumer + seed row.
  qualifiers?: string[]; // e.g. red (bell pepper), unsalted (butter)
  density?: number;
  massUnit?: string;
  volumeUnit?: string;
}

export interface Ingredient extends IngredientBase {
  id: number;
}

export interface IngredientCreate extends IngredientBase {

}

// "{qty}{unit} {IngredientBase.name}',' {IngredientBase.qualifiers[i]}, {RecipeIngredient.modifiers[i]},...
// Ex. 3 g ginger, minced
// Ex. 2 cups flour, all-purpose, sifted
export interface RecipeIngredient extends IngredientBase {
  qty: number;
  unit: MassUnit | VolumeUnit;
  order: number;
  modifiers?: string[]; // e.g. minced (garlic), sifted (flour), melted (butter)
}
export interface RecipeInstruction {
  instruction: string;
  order: number;
  ingredient?: RecipeIngredient;
  notes?: string;
}

interface RecipeKindBase {
  name: string; // meat, milk, fish, veg, vegan, other
  color: string; // Hex codes
}

export interface RecipeKind extends RecipeKindBase {
  id: number;
}

export interface RecipeKindCreate extends RecipeKindBase {

}

interface RecipeBase {
  title: string;
  // TODO: Customizable meal types/colors
  lastAssigned: string;
  notes?: string;
  // tags, recipeIngredients, recipeInstructions: frontend-only today — backend
  // RecipeBase silently strips them on POST /recipe. The backend wiring is
  // tracked in plans/backend/recipe-canonical-format-and-seeding.md; when that
  // lands, RecipePublicFull will carry ingredients + instructions and these
  // fields become real round-trip data.
  tags?: string[];
  recipeIngredients?: RecipeIngredient[];
  recipeInstructions?: RecipeInstruction[];

  recipe_kind_id: number; // meat, milk, fish, veg, vegan, other
}

export interface Recipe extends RecipeBase {
  id: number;
}

export interface RecipeCreate extends RecipeBase {

}

interface MealPlanBase {
  date: Date;
  mealOfDay: string;

  recipe_id: number;
  // Optional by design: when omitted in MealPlanCreate, the broadcast branch in
  // handleMealSelect fans the recipe out to all users (one POST per user, each
  // with a concrete user_id). Persisted MealPlan rows always have a concrete FK.
  user_id?: number;
}

export interface MealPlan extends MealPlanBase {
  id: number;
  user_id: number;
}

export interface MealPlanCreate extends MealPlanBase {

}

export interface MealPlanCellSelection {
  date: Date;
  mealOfDay: string;
}

// "{containerSize}'x' {qty}{unit} {Ingredient.name}',' {Ingredient.qualifier[i]},...""
// Ex. 1.75x 16 oz seed, flax, ground
export interface PantryItemBase {
  ingredient_id: number;
  containerSize: number; // quantity of ingredient per container
  containerUnit: MassUnit | VolumeUnit;
  qty: number; // number of containers
  expiryDate?: string;
  lastStocked: string;
  brand?: string;
  store?: string;
}

export interface PantryItem extends PantryItemBase {
  id: number;
}

export interface PantryItemCreate extends PantryItemBase {

}

export interface UserBase {
  name: string;
}
export interface User extends UserBase {
  id: number;
}

export interface UserCreate extends UserBase {

}

export interface DayNotesCellBase {
    date: Date;
    notes?: string | undefined;
}
export interface DayNotesCell extends DayNotesCellBase {
  id: number;
}

export interface DayNotesCellCreate extends DayNotesCellBase {

}