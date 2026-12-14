import { daysOfWeek, undefinedRecipeKindColor } from "@/assets/constants";
import { MealPlan, Recipe, RecipeKind } from "@/types/MealPlanTypes";

export const getRecipeFromId = (recipes: Recipe[], recipe_id: number): Recipe | null => {
    if (recipe_id === 0) return null;
    return recipes.find(recipe => recipe.id === recipe_id) ?? null;
};

export const getMealPlan = (mealPlans: MealPlan[], dayOfWeek: string, mealOfDay: string): MealPlan | null => {
    return mealPlans.find(cell => {
        const cellDate: Date = new Date(cell.date);
        // The API's 'YYYY-MM-DD' parses as UTC midnight, so the UTC fields are the
        // stored calendar date in any time zone.
        const mealPlanDay = new Date(cellDate.getUTCFullYear(), cellDate.getUTCMonth(), cellDate.getUTCDate());
        return daysOfWeek[mealPlanDay.getDay()] === dayOfWeek && cell.mealOfDay === mealOfDay;
    }) ?? null;
};

export const getRecipeKindColorFromRecipe = (recipeKinds: RecipeKind[], recipe: Recipe): string => {
    if (recipe == null) return '';
    const kind = recipeKinds.find(recipeKind => recipeKind.id === recipe.recipe_kind_id);
    return kind ? kind.color : undefinedRecipeKindColor;
};
