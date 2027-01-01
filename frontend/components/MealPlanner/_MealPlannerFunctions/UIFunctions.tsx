import { Dispatch, SetStateAction } from "react";
import { MealPlanCellSelection, Recipe } from "@/types/MealPlanTypes";
import { recipesAPI } from "@/api/recipesAPI";

export type PanelSetters = {
    setShowMealSelectionPanel: Dispatch<SetStateAction<boolean>>;
    setShowRecipePanel: Dispatch<SetStateAction<boolean>>;
    closeRecipeEditor: () => void;
};

export const closeAllPanels = ({ setShowMealSelectionPanel, setShowRecipePanel, closeRecipeEditor }: PanelSetters): void => {
    setShowMealSelectionPanel(false);
    setShowRecipePanel(false);
    closeRecipeEditor();
};

export const handleChangeMeal = ({ setShowMealSelectionPanel, setShowRecipePanel }: Pick<PanelSetters, 'setShowMealSelectionPanel' | 'setShowRecipePanel'>): void => {
    setShowMealSelectionPanel(true);
    setShowRecipePanel(false);
};

type CellClickSetters = {
    cellClickBool: boolean;
    setSelectedCell: Dispatch<SetStateAction<MealPlanCellSelection | null>>;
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
    recipeKindColor?: string,
    user_id?: number
): void => {
    if (!cellClickBool) return;

    setSelectedCell({ date: cellDate, mealOfDay, user_id });
    setCellClickBool(false);

    if (recipe && recipeKindColor) {
        // Show the panel immediately off the lightweight list recipe (header/notes
        // only), then hydrate the nested recipeIngredients/instructions: GET /recipes/
        // returns the scalar RecipePublic shape, so the full RecipePanel body only
        // populates after the per-recipe GET /recipe/{id} resolves.
        setSelectedRecipe(recipe);
        setShowRecipePanel(true);
        recipesAPI
            .getRecipe(recipe.id)
            .then((fullRecipe) => setSelectedRecipe(fullRecipe))
            .catch((err) => {
                // BaseAPI.request already logs every non-404 failure in all builds,
                // so this DEV-only log adds context without a duplicate in production.
                if (import.meta.env.DEV) {
                    console.error("Failed to load recipe details:", err);
                }
            });
    } else {
        setShowMealSelectionPanel(true);
    }
};
