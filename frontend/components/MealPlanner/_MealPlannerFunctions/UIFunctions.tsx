import { useEffect, useRef } from "react";
import { Recipe } from "../../../types/MealPlanTypes";

import { MealPlannerStates } from "../_MealPlannerStates.tsx";

const { recipes, setRecipes, users, setUsers, mealPlans, setMealPlans, showMealSelectionPanel, setShowMealSelectionPanel, showCreateRecipeModal, setShowCreateRecipeModal, selectedCell, setSelectedCell, showRecipePanel, setShowRecipePanel, selectedRecipe, setSelectedRecipe, cellClickBool, setCellClickBool, loading, setLoading, error, setError, dateWeekStartsWith, setDateWeekStartsWith } = MealPlannerStates();

export const closeAllPanels = (): void => {
    setShowMealSelectionPanel(false);
    setShowRecipePanel(false);
    setShowCreateRecipeModal(false);
};

// If user had a meal selected and elects to change it, close recipe panel and offer selection panel
export const handleChangeMeal = (): void => {
    setShowMealSelectionPanel(true);
    setShowRecipePanel(false);
};

export const handleCellClick = (cellDate: Date, mealOfDay: string, recipe?: Recipe, recipeKindColor?: string): void => {
    // Panel open, cell clicks disabled
    if (!cellClickBool) return;

    // Cell clicks allowed. Open panel, then disable cell clicks.
    setSelectedCell({
        date: cellDate,
        mealOfDay: mealOfDay,
    });
    setCellClickBool(false);

    if (recipe && recipeKindColor) {
        setSelectedRecipe(recipe);
        setShowRecipePanel(true);
    } else {
        setShowMealSelectionPanel(true);
    }
}

export const useOutsideClick = (callback: () => void) => {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutOfPanel = (event: MouseEvent | TouchEvent) => {
            console.log(event.target)
            if (ref.current && !ref.current.contains(event.target as Node)) {
                callback();
            }
        }

        document.addEventListener('mousedown', handleClickOutOfPanel);
        document.addEventListener('touchstart', handleClickOutOfPanel);

        return () => {
            document.removeEventListener('mousedown', handleClickOutOfPanel);
            document.removeEventListener('touchstart', handleClickOutOfPanel);
        };
    }, [callback]);

    return ref;
};