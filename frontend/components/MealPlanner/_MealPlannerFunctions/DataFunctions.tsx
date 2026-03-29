import { daysOfWeek, undefinedRecipeKindColor } from "../../../assets/constants";
import { MealPlan, Recipe } from "../../../types/MealPlanTypes";
import { recipeKinds } from "../../M4IStates";

import { MealPlannerStates } from "../_MealPlannerStates.tsx";
const { recipes, setRecipes, users, setUsers, mealPlans, setMealPlans, showMealSelectionPanel, setShowMealSelectionPanel, showCreateRecipeModal, setShowCreateRecipeModal, selectedCell, setSelectedCell, showRecipePanel, setShowRecipePanel, selectedRecipe, setSelectedRecipe, cellClickBool,
    setCellClickBool,
    loading,
    setLoading,
    error,
    setError,
    dateWeekStartsWith,
    setDateWeekStartsWith } = MealPlannerStates();

export const getRecipeFromId = (recipe_id: number): Recipe | null => {
    if (recipe_id === 0) return null;
    return recipes.find(recipe => {
        return recipe.id === recipe_id
    }) ?? null
}

export const getMealPlan = (dayOfWeek: string, mealOfDay: string): MealPlan | null => {
    return mealPlans.find(cell => {
        let cellDate: Date = new Date(cell.date);
        // Even though ^Date, v string
        // console.log(typeof cell.date)
        // Hence "typecasting...sorta" to Date
        const year = cellDate.getUTCFullYear();
        const month = cellDate.getMonth();
        const cellDay = cellDate.getDate();
        const mealPlanDay = new Date(year, month, cellDay + 1);

        return daysOfWeek[mealPlanDay.getDay()] == dayOfWeek && cell.mealOfDay == mealOfDay
    }) ?? null;
}

export const getRecipeKindColorFromRecipe = (recipe: Recipe): string => {
    if (recipe == null) return '';
    const kind = recipeKinds.find(recipeKind => recipeKind.id === recipe.recipe_kind_id);
    const recipeKindColor = kind ? kind.color : undefinedRecipeKindColor;
    return recipeKindColor
}