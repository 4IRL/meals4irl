import { Dispatch, SetStateAction, useEffect } from "react";
import { MealPlan, Recipe } from "../../../types/MealPlanTypes";

import { fetchMealPlans, fetchRecipes } from "./APIFunctions.tsx";
import { closeAllPanels } from "./UIFunctions.tsx";

type ApplyHooksProps = {
    setCellClickBool: Dispatch<SetStateAction<boolean>>;
    showRecipePanel: boolean;
    showMealSelectionPanel: boolean;
    showCreateRecipeModal: boolean;
    // Setters for data fetching
    setRecipes: Dispatch<SetStateAction<Recipe[]>>;
    setMealPlans: Dispatch<SetStateAction<MealPlan[]>>;
    setLoading: Dispatch<SetStateAction<boolean>>;
    setError: Dispatch<SetStateAction<string | null>>;
    dateWeekStartsWith: Date;
    // Setters for closing panels
    setShowMealSelectionPanel: Dispatch<SetStateAction<boolean>>;
    setShowRecipePanel: Dispatch<SetStateAction<boolean>>;
    setShowCreateRecipeModal: Dispatch<SetStateAction<boolean>>;
};

export const applyHooks = ({
    setCellClickBool,
    showRecipePanel,
    showMealSelectionPanel,
    showCreateRecipeModal,
    setRecipes,
    setMealPlans,
    setLoading,
    setError,
    dateWeekStartsWith,
    setShowMealSelectionPanel,
    setShowRecipePanel,
    setShowCreateRecipeModal,
}: ApplyHooksProps) => {
    const panelSetters = { setShowMealSelectionPanel, setShowRecipePanel, setShowCreateRecipeModal };

    useEffect(() => {
        const handleEsc = (event: { key: string }): void => {
            if (event.key === 'Escape') {
                closeAllPanels(panelSetters);
            }
        };
        window.addEventListener('keydown', handleEsc);
        return () => window.removeEventListener('keydown', handleEsc);
    }, []);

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
    }, []);

    useEffect(() => {
        fetchRecipes({ setRecipes, setLoading, setError });
        fetchMealPlans({ setMealPlans, setLoading, setError, dateWeekStartsWith });
    }, []);

    useEffect(() => {
        setCellClickBool(!(showRecipePanel || showMealSelectionPanel || showCreateRecipeModal));
    }, [showRecipePanel, showMealSelectionPanel, showCreateRecipeModal]);
};
