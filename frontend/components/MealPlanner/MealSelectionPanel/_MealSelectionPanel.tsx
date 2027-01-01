import { useState } from "react";

import { Recipe } from '@/types/MealPlanTypes';
import MealSelectionPanelHeader from "./MealSelectionPanelHeader";
import MealSearchBar from './MealSearchBar';
import MealOptionsList from './MealOptionsList';
import AddRecipeButton from './AddRecipeButton';
import SplitMealButton from './SplitMealButton';
import PlannerPanel from "@/components/MealPlanner/PlannerPanel";

interface MealSelectionPanelProps {
    setShowMealSelectionPanel: (useState: boolean) => void;
    selectMeal: (recipe_id: number) => void;
    // Clears the slot; left out while the slot is empty.
    clearMeal?: () => void;
    // A pick or clear is being saved.
    saving: boolean;
    // Why the last pick or clear did not (fully) go through.
    error: string | null;
    onAddRecipe: () => void;
    // Gives each person their own meal in this slot, or everyone one meal again when `person` is
    // set; left out with fewer than two users.
    toggleSplit?: () => void;
    // Whose meal is picked, in a split slot.
    person?: string;
    getRecipeKindColor: (recipe: Recipe) => string;
    recipes: Recipe[];
    dayOfWeek: string;
    mealOfDay: string;
}

const MealSelectionPanel = ({ setShowMealSelectionPanel, selectMeal, clearMeal, saving, error, onAddRecipe, toggleSplit, person, getRecipeKindColor, recipes, dayOfWeek, mealOfDay }: MealSelectionPanelProps) => {
    const [searchQuery, setSearchQuery] = useState<string>('');

    // Sorts recipes by lastAssigned date value in Meal Object. TODO: update `...sampleMeals` with database input
    const sortedRecipes = [...recipes].sort((a, b) => {
        return new Date(a.lastAssigned).getTime() - new Date(b.lastAssigned).getTime();
    });

    // Filters recipes by substring entered by user
    const filteredRecipes = sortedRecipes.filter(meal =>
        meal.title.toLowerCase().includes(searchQuery.toLowerCase())
    );

    return (
        <PlannerPanel
            id="mealSelectionPanel"
            className="fixed inset-y-0 right-0 w-full sm:w-96 xl:w-1/4 bg-gray-800 text-white shadow-lg transform transition-transform z-10 p-6 flex flex-col border-l border-gray-700"
            onOutsideClick={() => setShowMealSelectionPanel(false)}
        >
            {/* Meal Selection Panel Header */}
            <MealSelectionPanelHeader
                showMealSelectionPanel={setShowMealSelectionPanel}
                dayOfWeek={dayOfWeek}
                mealOfDay={mealOfDay}
                person={person}
                clearMeal={clearMeal}
                saving={saving}
            />

            {error && <p role="alert" className="mb-4 text-red-400 [overflow-wrap:anywhere]">{error}</p>}

            {/* Search Input */}
            <MealSearchBar
                onChange={setSearchQuery}
                value={searchQuery}
            />

            {/* Meal List */}
            <MealOptionsList
                selectMeal={selectMeal}
                saving={saving}
                getRecipeKindColor={getRecipeKindColor}
                recipes={filteredRecipes}
            />

            {/* Only the list above scrolls, so these stay in view. */}
            <div className="shrink-0">
                <AddRecipeButton onClick={onAddRecipe} />

                {/* Assign Different Meals for Users for Selected Slot */}
                {toggleSplit && <SplitMealButton onClick={toggleSplit} split={person !== undefined} disabled={saving} />}
            </div>
        </PlannerPanel>
    )
}

export default MealSelectionPanel;