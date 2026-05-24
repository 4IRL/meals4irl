import { Dispatch, SetStateAction } from "react";
import { recipesAPI } from "../../../apiServiceClasses/recipesAPI.ts";
import { mealPlanAPI } from "../../../apiServiceClasses/mealPlanAPI.ts";
import { MealPlan, MealPlanCellSelection, Recipe, User } from "../../../types/MealPlanTypes.ts";
import { PanelSetters, closeAllPanels } from "./UIFunctions.tsx";

type BaseSetters = {
    setLoading?: Dispatch<SetStateAction<boolean>>;
    setError?: Dispatch<SetStateAction<string | null>>;
};

type FetchRecipesSetters = BaseSetters & { setRecipes: Dispatch<SetStateAction<Recipe[]>> };
type FetchMealPlansSetters = BaseSetters & {
    setMealPlans: Dispatch<SetStateAction<MealPlan[]>>;
    dateWeekStartsWith: Date;
};
type HandleMealSelectArgs = FetchMealPlansSetters & PanelSetters & {
    selectedCell: MealPlan | MealPlanCellSelection | null;
    users: User[];
};

export const fetchRecipes = async ({ setRecipes, setLoading, setError }: FetchRecipesSetters) => {
    try {
        const recipes = await recipesAPI.getRecipes();
        setRecipes(recipes);
    } catch (err) {
        setError?.(err instanceof Error ? err.message : 'Failed to load recipes');
        console.error('Load recipes error:', err);
        return null;
    } finally {
        setLoading?.(false);
    }
};

export const fetchMealPlans = async ({ setMealPlans, setLoading, setError, dateWeekStartsWith }: FetchMealPlansSetters) => {
    try {
        const mealPlans = await mealPlanAPI.getMealPlansDateBounded(dateWeekStartsWith);
        setMealPlans(mealPlans);
    } catch (err) {
        setError?.(err instanceof Error ? err.message : 'Failed to load meal plan');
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
