import { useEffect, useRef } from "react";
import { Dispatch, SetStateAction } from "react";
import { MealPlan, MealPlanCreate, Recipe } from "../../../types/MealPlanTypes";

export type PanelSetters = {
    setShowMealSelectionPanel: Dispatch<SetStateAction<boolean>>;
    setShowRecipePanel: Dispatch<SetStateAction<boolean>>;
    setShowCreateRecipeModal: Dispatch<SetStateAction<boolean>>;
};

export const closeAllPanels = ({ setShowMealSelectionPanel, setShowRecipePanel, setShowCreateRecipeModal }: PanelSetters): void => {
    setShowMealSelectionPanel(false);
    setShowRecipePanel(false);
    setShowCreateRecipeModal(false);
};

export const handleChangeMeal = ({ setShowMealSelectionPanel, setShowRecipePanel }: Pick<PanelSetters, 'setShowMealSelectionPanel' | 'setShowRecipePanel'>): void => {
    setShowMealSelectionPanel(true);
    setShowRecipePanel(false);
};

type CellClickSetters = {
    cellClickBool: boolean;
    setSelectedCell: Dispatch<SetStateAction<MealPlan | MealPlanCreate | null>>;
    setCellClickBool: Dispatch<SetStateAction<boolean>>;
    setSelectedRecipe: Dispatch<SetStateAction<Recipe | null>>;
    setShowRecipePanel: Dispatch<SetStateAction<boolean>>;
    setShowMealSelectionPanel: Dispatch<SetStateAction<boolean>>;
};

export const handleCellClick = (
    { cellClickBool, setSelectedCell, setCellClickBool, setSelectedRecipe, setShowRecipePanel, setShowMealSelectionPanel }: CellClickSetters,
    cellDate: Date,
    mealOfDay: string,
    recipe?: Recipe,
    recipeKindColor?: string
): void => {
    if (!cellClickBool) return;

    setSelectedCell({ date: cellDate, mealOfDay });
    setCellClickBool(false);

    if (recipe && recipeKindColor) {
        setSelectedRecipe(recipe);
        setShowRecipePanel(true);
    } else {
        setShowMealSelectionPanel(true);
    }
};

export const useOutsideClick = (callback: () => void) => {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutOfPanel = (event: MouseEvent | TouchEvent) => {
            if (ref.current && !ref.current.contains(event.target as Node)) {
                callback();
            }
        };

        document.addEventListener('mousedown', handleClickOutOfPanel);
        document.addEventListener('touchstart', handleClickOutOfPanel);

        return () => {
            document.removeEventListener('mousedown', handleClickOutOfPanel);
            document.removeEventListener('touchstart', handleClickOutOfPanel);
        };
    }, [callback]);

    return ref;
};
