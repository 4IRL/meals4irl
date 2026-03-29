import { useEffect } from "react";

import { fetchMealPlans, fetchRecipes, fetchUsers } from "./APIFunctions";
import { fetchRecipeKinds } from "../../_M4IFunctions/APIFunctions";
import { closeAllPanels } from "./UIFunctions";

import { MealPlannerStates } from "../_MealPlannerStates.tsx";

type applyHooksProps = {
    setCellClickBool: (cellClickBool: boolean) => void;
    showRecipePanel: boolean;
    showMealSelectionPanel: boolean;
    showCreateRecipeModal: boolean;
};

export const applyHooks = ({setCellClickBool, showRecipePanel, showMealSelectionPanel, showCreateRecipeModal}: applyHooksProps) => {
    // Close any panels if Escape key is pressed (not really needed in final touchscreen-based app)
    useEffect(() => {
        const handleEsc = (event: { key: string; }): void => {
            if (event.key === 'Escape') {
                closeAllPanels();
            }
        };

        window.addEventListener('keydown', handleEsc);

        return () => {
            window.removeEventListener('keydown', handleEsc);
        };
    }, []);

    // TODO: Close all panels if user clicks outside of them
    // https://react.dev/reference/react/useRef
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const mealSelectionPanel = document.getElementById('mealSelectionPanelHeader');
            const recipePanel = document.getElementById('recipePanelHeader');

            if (mealSelectionPanel && !mealSelectionPanel.contains(event.target as Node) &&
                recipePanel && !recipePanel.contains(event.target as Node)) {
                closeAllPanels();
            }
        };

        window.addEventListener('click', handleClickOutside);

        return () => {
            window.removeEventListener('click', handleClickOutside);
        };
    }, []);

    // Initialize on-load
    useEffect(() => {
        fetchRecipes();
        fetchUsers();
        fetchMealPlans();
        fetchRecipeKinds();
    }, []);

    useEffect(() => {
        if (showRecipePanel || showMealSelectionPanel || showCreateRecipeModal) {
            setCellClickBool(false);
        } else {
            setCellClickBool(true);
        }

    }, [showRecipePanel, showMealSelectionPanel, showCreateRecipeModal])
}    