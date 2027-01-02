import { undefinedRecipeKindColor } from "@/assets/constants";
import { Recipe, RecipeKind } from "@/types/MealPlanTypes";

export const getRecipeFromId = (recipes: Recipe[], recipe_id: number): Recipe | null => {
    if (recipe_id === 0) return null;
    return recipes.find(recipe => recipe.id === recipe_id) ?? null;
};

export const getRecipeKindColorFromRecipe = (recipeKinds: RecipeKind[], recipe: Recipe): string => {
    if (recipe == null) return '';
    const kind = recipeKinds.find(recipeKind => recipeKind.id === recipe.recipe_kind_id);
    return kind ? kind.color : undefinedRecipeKindColor;
};
