import { Dispatch, SetStateAction, useEffect } from "react";
import { MealPlan, Recipe } from "@/types/MealPlanTypes";

import { fetchMealPlans, fetchRecipes } from "./APIFunctions";
import { PanelSetters, closeAllPanels } from "./UIFunctions";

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
    // Setters for closing panels; callers memoise the object so its identity is stable
    panelSetters: PanelSetters;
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
    panelSetters,
}: ApplyHooksProps) => {
    // panelSetters must be identity-stable (the caller memoises it); the other
    // setters are useState setters, which React keeps stable.
    useEffect(() => {
        const handleEsc = (event: { key: string }): void => {
            if (event.key === 'Escape') {
                closeAllPanels(panelSetters);
            }
        };
        window.addEventListener('keydown', handleEsc);
        return () => window.removeEventListener('keydown', handleEsc);
    }, [panelSetters]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const mealSelectionPanel = document.getElementById('mealSelectionPanelHeader');
            const recipePanel = document.getElementById('recipePanelHeader');

            if (mealSelectionPanel && !mealSelectionPanel.contains(event.target as Node) &&
                recipePanel && !recipePanel.contains(event.target as Node)) {
                closeAllPanels(panelSetters);
            }
        };
        window.addEventListener('click', handleClickOutside);
        return () => window.removeEventListener('click', handleClickOutside);
    }, [panelSetters]);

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
