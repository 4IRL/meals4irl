import { useState } from "react";

import { closeAllPanels } from "./UIFunctions.tsx";
// TODO: Figure out how to import these types correctly using aliases
import { usersAPI } from "../../../apiServiceClasses/usersAPI.ts";
import { recipesAPI } from "../../../apiServiceClasses/recipesAPI.ts";
import { mealPlanAPI } from "../../../apiServiceClasses/mealPlanAPI.ts";
import { User } from "../../../types/MealPlanTypes.ts";

import { MealPlannerStates } from "../_MealPlannerStates.tsx";
const { recipes, setRecipes, users, setUsers, mealPlans, setMealPlans, showMealSelectionPanel, setShowMealSelectionPanel, showCreateRecipeModal, setShowCreateRecipeModal, selectedCell, setSelectedCell, showRecipePanel, setShowRecipePanel, selectedRecipe, setSelectedRecipe, cellClickBool,
    setCellClickBool,
    loading,
    setLoading,
    error,
    setError,
    dateWeekStartsWith,
    setDateWeekStartsWith } = MealPlannerStates();

export const fetchRecipes = async () => {
    try {
        // const recipeTitlesAndKindIds = await recipesAPI.getRecipeTitlesAndKindIds();
        const recipes = await recipesAPI.getRecipes();
        setRecipes(recipes);
    } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load recipes');
        console.error('Load recipes error:', err);
        return null;
    } finally {
        setLoading(false);
    }
};

export const fetchUsers = async () => {
    try {
        const users = await usersAPI.getUsers();
        setUsers(users);
    } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load users');
        console.error('Load user error:', err);
        return null;
    } finally {
        setLoading(false);
    }
};

export const fetchMealPlans = async () => {
    try {
        const mealPlans = await mealPlanAPI.getMealPlansDateBounded(dateWeekStartsWith);
        setMealPlans(mealPlans);
    } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load meal plan');
        console.error('Load meal plan error:', err);
        return null;
    } finally {
        setLoading(false);
    }
};

// Once user selects a meal from the side panel list, adjust the corresponding MealPlan Object accordingly
const handleMealSelect = async (recipe_id: number, user_id?: number): Promise<void> => {
    if (selectedCell) {
        console.log("Assigning recipe: ", recipe_id, " to ", selectedCell.mealOfDay, " for ", selectedCell.date)

        if (user_id) {
            // TODO: Assign different mealPlans to each user
        }
        // const mealPlanCell: MealPlan | undefined = getMealCell(day, mealOfDay);

        // if (selectedCell) {
        //     const key = `${selectedCell.day}-${selectedCell.mealType}`;
        //     setMealPlan({
        //         ...mealPlan,
        //         [key]: recipe_id
        //     });
        //     setShowMealSelectionPanel(false);
        // }

        // setLoading(true);
        // // Check if a recipe is already assigned to currently selected dayOfWeek and mealOfDay (selectedCell)
        // const selectedMealPlan: MealPlan | null = selectedCell;
        // if (selectedCell is MealPlan) {
        //     const assignedRecipeID: number | undefined = selectedMealPlan?.id;
        // }
        if (!user_id) {
            users.map(async (user: User) => {
                try {
                    if (selectedCell) { // not sure why it requires me to do this check again since it's all nested within a similar conditional check...
                        await mealPlanAPI.createMealPlan(
                            {
                                date: selectedCell.date,
                                mealOfDay: selectedCell.mealOfDay,

                                recipe_id: recipe_id,
                                user_id: user.id,
                            }
                        );
                    }
                    await fetchMealPlans();
                    closeAllPanels();
                } catch (error) {
                    console.error('Error handling meal plan item:', error);

                }
            })
        }
    }
};