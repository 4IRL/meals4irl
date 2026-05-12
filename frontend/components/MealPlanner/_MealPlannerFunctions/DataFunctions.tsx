import { daysOfWeek, undefinedRecipeKindColor } from "../../../assets/constants";
import { MealPlan, Recipe, RecipeKind } from "../../../types/MealPlanTypes";

export const getRecipeFromId = (recipes: Recipe[], recipe_id: number): Recipe | null => {
    if (recipe_id === 0) return null;
    return recipes.find(recipe => recipe.id === recipe_id) ?? null;
};

export const getMealPlan = (mealPlans: MealPlan[], dayOfWeek: string, mealOfDay: string): MealPlan | null => {
    return mealPlans.find(cell => {
        const cellDate: Date = new Date(cell.date);
        const year = cellDate.getUTCFullYear();
        const month = cellDate.getMonth();
        const cellDay = cellDate.getDate();
        const mealPlanDay = new Date(year, month, cellDay + 1);
        return daysOfWeek[mealPlanDay.getDay()] === dayOfWeek && cell.mealOfDay === mealOfDay;
    }) ?? null;
};

export const getRecipeKindColorFromRecipe = (recipeKinds: RecipeKind[], recipe: Recipe): string => {
    if (recipe == null) return '';
    const kind = recipeKinds.find(recipeKind => recipeKind.id === recipe.recipe_kind_id);
    return kind ? kind.color : undefinedRecipeKindColor;
};
