import { Dispatch, SetStateAction, useEffect } from "react";
import { MealPlan, Recipe, RecipeKind, User } from "../../../types/MealPlanTypes";

import { fetchMealPlans, fetchRecipes, fetchUsers } from "./APIFunctions";
import { fetchRecipeKinds } from "../../_M4IFunctions/APIFunctions";
import { closeAllPanels } from "./UIFunctions";

type ApplyHooksProps = {
    setCellClickBool: Dispatch<SetStateAction<boolean>>;
    showRecipePanel: boolean;
    showMealSelectionPanel: boolean;
    showCreateRecipeModal: boolean;
    // Setters for data fetching
    setRecipes: Dispatch<SetStateAction<Recipe[]>>;
    setUsers: Dispatch<SetStateAction<User[]>>;
    setMealPlans: Dispatch<SetStateAction<MealPlan[]>>;
    setRecipeKinds: Dispatch<SetStateAction<RecipeKind[]>>;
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
    setUsers,
    setMealPlans,
    setRecipeKinds,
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
        fetchUsers({ setUsers, setLoading, setError });
        fetchMealPlans({ setMealPlans, setLoading, setError, dateWeekStartsWith });
        fetchRecipeKinds({ setRecipeKinds, setLoading, setError });
    }, []);

    useEffect(() => {
        setCellClickBool(!(showRecipePanel || showMealSelectionPanel || showCreateRecipeModal));
    }, [showRecipePanel, showMealSelectionPanel, showCreateRecipeModal]);
};
