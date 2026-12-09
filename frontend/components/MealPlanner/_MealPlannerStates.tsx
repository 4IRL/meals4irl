import { useState } from "react";

import { MealPlan, MealPlanCellSelection, Recipe } from '@/types/MealPlanTypes';
import type { LeftoverOffer } from './_MealPlannerFunctions/APIFunctions';

export const MealPlannerStates = () => {
     const [recipes, setRecipes] = useState<Recipe[]>([]);
    // Recipes back both the grid cells and the selection panel, so a failed load
    // would otherwise show as empty cells and an empty list with no explanation.
    const [recipesError, setRecipesError] = useState<string | null>(null);
     const [mealPlans, setMealPlans] = useState<MealPlan[]>([]);

    // Meal plans are date-bounded, so the grid refetches them on every week
    // change. A failure there must be visible: the previous week's plans are
    // still in state, and rendering them under the newly-selected week's
    // header would present them as that week's meals.
    const [mealPlansLoading, setMealPlansLoading] = useState<boolean>(true);
    const [mealPlansError, setMealPlansError] = useState<string | null>(null);
    // A failed leftover-lunch offer: shown above the grid, which stays visible
    // because the dinner (and any lunches that did save) are real.
    const [leftoverError, setLeftoverError] = useState<string | null>(null);
    // The open "Add leftovers?" offer after a dinner pick; null = no dialog.
    const [leftoverOffer, setLeftoverOffer] = useState<LeftoverOffer | null>(null);
    const [leftoverSaving, setLeftoverSaving] = useState<boolean>(false);

    // Assigning or Creating meals
     const [showMealSelectionPanel, setShowMealSelectionPanel] = useState<boolean>(false);
     const [showCreateRecipeModal, setShowCreateRecipeModal] = useState<boolean>(false);

    // Read or Update meals
     const [selectedCell, setSelectedCell] = useState<MealPlan | MealPlanCellSelection | null>(null);

    // Recipe Panel
     const [showRecipePanel, setShowRecipePanel] = useState<boolean>(false);
     const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
    // The recipe CreateRecipeModal edits; null means create mode.
     const [recipeToEdit, setRecipeToEdit] = useState<Recipe | null>(null);

    // UI Limitations
    // If panels are open, disable cell clicks
     const [cellClickBool, setCellClickBool] = useState<boolean>(true);

    const findDateWeekStartsWith = () => {
        const today = new Date();
        const thisSunday = new Date();
        const day: number = today.getDay();
        thisSunday.setDate(today.getDate() - day);
        return thisSunday;
    }
    // TODO: setDateWeekStartsWith from toggle left-right week selector
     const [dateWeekStartsWith, setDateWeekStartsWith] = useState<Date>(findDateWeekStartsWith());

      return {
        recipes,
        setRecipes,
        recipesError,
        setRecipesError,
        mealPlans,
        setMealPlans,
        mealPlansLoading,
        setMealPlansLoading,
        mealPlansError,
        setMealPlansError,
        leftoverError,
        setLeftoverError,
        leftoverOffer,
        setLeftoverOffer,
        leftoverSaving,
        setLeftoverSaving,
        showMealSelectionPanel,
        setShowMealSelectionPanel,
        showCreateRecipeModal,
        setShowCreateRecipeModal,
        selectedCell,
        setSelectedCell,
        showRecipePanel,
        setShowRecipePanel,
        selectedRecipe,
        setSelectedRecipe,
        recipeToEdit,
        setRecipeToEdit,
        cellClickBool,
        setCellClickBool,
        dateWeekStartsWith,
        setDateWeekStartsWith
      };
}