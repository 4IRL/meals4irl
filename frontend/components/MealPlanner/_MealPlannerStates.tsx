import { useState } from "react";

// TODO: Figure out how to import these types correctly using aliases
import { MealPlan, MealPlanCreate, Recipe, User } from '../../types/MealPlanTypes.ts';

export const MealPlannerStates = () => {
     const [recipes, setRecipes] = useState<Recipe[]>([]);
     const [mealPlans, setMealPlans] = useState<MealPlan[]>([]);

    // Assigning or Creating meals
     const [showMealSelectionPanel, setShowMealSelectionPanel] = useState<boolean>(false);
     const [showCreateRecipeModal, setShowCreateRecipeModal] = useState<boolean>(false);

    // Read or Update meals
     const [selectedCell, setSelectedCell] = useState<MealPlan | MealPlanCreate | null>(null);

    // Recipe Panel
     const [showRecipePanel, setShowRecipePanel] = useState<boolean>(false);
     const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);

    // UI Limitations
    // If panels are open, disable cell clicks
     const [cellClickBool, setCellClickBool] = useState<boolean>(true);

     const [loading, setLoading] = useState(true);
     const [error, setError] = useState<string | null>(null);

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
        mealPlans,
        setMealPlans,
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
        cellClickBool,
        setCellClickBool,
        loading,
        setLoading,
        error,
        setError,
        dateWeekStartsWith,
        setDateWeekStartsWith
      };
}