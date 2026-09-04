import { Dispatch, SetStateAction, useEffect } from "react";
import { MealPlan, Recipe } from "@/types/MealPlanTypes";

import { fetchMealPlans, fetchRecipes } from "./APIFunctions";
import { closeAllPanels } from "./UIFunctions";

type ApplyHooksProps = {
    setCellClickBool: Dispatch<SetStateAction<boolean>>;
    showRecipePanel: boolean;
    showMealSelectionPanel: boolean;
    showCreateRecipeModal: boolean;
    // Setters for data fetching
    setRecipes: Dispatch<SetStateAction<Recipe[]>>;
    setRecipesError: Dispatch<SetStateAction<string | null>>;
    setMealPlans: Dispatch<SetStateAction<MealPlan[]>>;
    setMealPlansLoading: Dispatch<SetStateAction<boolean>>;
    setMealPlansError: Dispatch<SetStateAction<string | null>>;
    dateWeekStartsWith: Date;
    // Setters for closing panels
    setShowMealSelectionPanel: Dispatch<SetStateAction<boolean>>;
    setShowRecipePanel: Dispatch<SetStateAction<boolean>>;
    setShowCreateRecipeModal: Dispatch<SetStateAction<boolean>>;
};

export const useApplyHooks = ({
    setCellClickBool,
    showRecipePanel,
    showMealSelectionPanel,
    showCreateRecipeModal,
    setRecipes,
    setRecipesError,
    setMealPlans,
    setMealPlansLoading,
    setMealPlansError,
    dateWeekStartsWith,
    setShowMealSelectionPanel,
    setShowRecipePanel,
    setShowCreateRecipeModal,
}: ApplyHooksProps) => {
    // React guarantees useState setter identities are stable, so the effects can
    // depend on the setters directly rather than on a memoised object.
    useEffect(() => {
        const handleEsc = (event: { key: string }): void => {
            if (event.key === 'Escape') {
                closeAllPanels({ setShowMealSelectionPanel, setShowRecipePanel, setShowCreateRecipeModal });
            }
        };
        window.addEventListener('keydown', handleEsc);
        return () => window.removeEventListener('keydown', handleEsc);
    }, [setShowMealSelectionPanel, setShowRecipePanel, setShowCreateRecipeModal]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const mealSelectionPanel = document.getElementById('mealSelectionPanelHeader');
            const recipePanel = document.getElementById('recipePanelHeader');

            if (mealSelectionPanel && !mealSelectionPanel.contains(event.target as Node) &&
                recipePanel && !recipePanel.contains(event.target as Node)) {
                closeAllPanels({ setShowMealSelectionPanel, setShowRecipePanel, setShowCreateRecipeModal });
            }
        };
        window.addEventListener('click', handleClickOutside);
        return () => window.removeEventListener('click', handleClickOutside);
    }, [setShowMealSelectionPanel, setShowRecipePanel, setShowCreateRecipeModal]);

    // Recipes are not date-bounded, so this stays a one-shot load.
    useEffect(() => {
        fetchRecipes({ setRecipes, setError: setRecipesError });
    }, [setRecipes, setRecipesError]);

    // Meal plans ARE date-bounded (getMealPlansDateBounded), so paging the week has
    // to refetch them -- previously this ran only on mount and the grid kept showing
    // the first week's plans.
    useEffect(() => {
        fetchMealPlans({
            setMealPlans,
            setLoading: setMealPlansLoading,
            setError: setMealPlansError,
            dateWeekStartsWith,
        });
    }, [setMealPlans, setMealPlansLoading, setMealPlansError, dateWeekStartsWith]);

    useEffect(() => {
        setCellClickBool(!(showRecipePanel || showMealSelectionPanel || showCreateRecipeModal));
    }, [setCellClickBool, showRecipePanel, showMealSelectionPanel, showCreateRecipeModal]);
};
