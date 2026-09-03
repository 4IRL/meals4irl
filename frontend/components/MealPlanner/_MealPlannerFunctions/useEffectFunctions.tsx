import { Dispatch, SetStateAction, useEffect, useMemo } from "react";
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
    setMealPlans: Dispatch<SetStateAction<MealPlan[]>>;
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
    setMealPlans,
    dateWeekStartsWith,
    setShowMealSelectionPanel,
    setShowRecipePanel,
    setShowCreateRecipeModal,
}: ApplyHooksProps) => {
    const panelSetters = useMemo(
        () => ({ setShowMealSelectionPanel, setShowRecipePanel, setShowCreateRecipeModal }),
        [setShowMealSelectionPanel, setShowRecipePanel, setShowCreateRecipeModal],
    );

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
        fetchRecipes({ setRecipes });
    }, [setRecipes]);

    // Meal plans ARE date-bounded (getMealPlansDateBounded), so paging the week has
    // to refetch them -- previously this ran only on mount and the grid kept showing
    // the first week's plans.
    useEffect(() => {
        fetchMealPlans({ setMealPlans, dateWeekStartsWith });
    }, [setMealPlans, dateWeekStartsWith]);

    useEffect(() => {
        setCellClickBool(!(showRecipePanel || showMealSelectionPanel || showCreateRecipeModal));
    }, [setCellClickBool, showRecipePanel, showMealSelectionPanel, showCreateRecipeModal]);
};
