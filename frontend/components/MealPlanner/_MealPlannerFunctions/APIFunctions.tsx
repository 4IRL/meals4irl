import { Dispatch, SetStateAction } from "react";
import { recipesAPI } from "@/api/recipesAPI";
import { mealPlanAPI } from "@/api/mealPlanAPI";
import { MealPlan, MealPlanCellSelection, Recipe, User } from "@/types/MealPlanTypes";
import type { ErrorSetter, LoadingSetter } from "@/types/SetterTypes";
import { PanelSetters, closeAllPanels } from "./UIFunctions";

// setError is required: the planner renders both recipe and meal-plan failures,
// so every caller must report them. setLoading stays optional because some
// refetches (the post-create recipe reload, the meal-select refetch) deliberately
// leave the current content in place rather than swapping in a placeholder.
type PlannerStatusSetters = {
    setLoading?: LoadingSetter;
    setError: ErrorSetter;
};

type FetchRecipesSetters = PlannerStatusSetters & { setRecipes: Dispatch<SetStateAction<Recipe[]>> };
type FetchMealPlansSetters = PlannerStatusSetters & {
    setMealPlans: Dispatch<SetStateAction<MealPlan[]>>;
    dateWeekStartsWith: Date;
};
type HandleMealSelectArgs = FetchMealPlansSetters & PanelSetters & {
    selectedCell: MealPlan | MealPlanCellSelection | null;
    users: User[];
};

export const fetchRecipes = async ({ setRecipes, setLoading, setError }: FetchRecipesSetters) => {
    // Status reflects this attempt only. Clearing the previous error up front,
    // rather than on success, means a retry shows the loading state instead of
    // the stale message it is retrying from.
    setLoading?.(true);
    setError(null);
    try {
        const recipes = await recipesAPI.getRecipes();
        setRecipes(recipes);
    } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load recipes');
        console.error('Load recipes error:', err);
        return null;
    } finally {
        setLoading?.(false);
    }
};

export const fetchMealPlans = async ({ setMealPlans, setLoading, setError, dateWeekStartsWith }: FetchMealPlansSetters) => {
    // Every fetch flips loading, not just the first: mealPlans still holds the
    // previously-loaded week, so without this the grid would keep rendering that
    // week's cells under the new week's dates for as long as the request is in flight.
    setLoading?.(true);
    setError(null);
    try {
        const mealPlans = await mealPlanAPI.getMealPlansDateBounded(dateWeekStartsWith);
        setMealPlans(mealPlans);
    } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load meal plan');
        console.error('Load meal plan error:', err);
        return null;
    } finally {
        setLoading?.(false);
    }
};

export const handleMealSelect = async (
    { selectedCell, users, setMealPlans, setLoading, setError, dateWeekStartsWith, setShowMealSelectionPanel, setShowRecipePanel, setShowCreateRecipeModal }: HandleMealSelectArgs,
    recipe_id: number,
    user_id?: number
): Promise<void> => {
    if (!selectedCell) return;

    const panelSetters = { setShowMealSelectionPanel, setShowRecipePanel, setShowCreateRecipeModal };

    try {
        if (user_id !== undefined) {
            await mealPlanAPI.createMealPlan({
                date: selectedCell.date,
                mealOfDay: selectedCell.mealOfDay,
                recipe_id,
                user_id,
            });
        } else {
            await Promise.all(users.map(async (user: User) => {
                await mealPlanAPI.createMealPlan({
                    date: selectedCell.date,
                    mealOfDay: selectedCell.mealOfDay,
                    recipe_id,
                    user_id: user.id,
                });
            }));
        }
        await fetchMealPlans({ setMealPlans, setLoading, setError, dateWeekStartsWith });
        closeAllPanels(panelSetters);
    } catch (error) {
        console.error('Error handling meal plan item:', error);
    }
};
