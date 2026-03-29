import { useState } from "react";

import { Recipe } from '../../../types/MealPlanTypes.ts';
import MealSelectionPanelHeader from "./MealSelectionPanelHeader.tsx";
import MealSearchBar from './MealSearchBar.tsx';
import MealOptionsList from './MealOptionsList.tsx';
import AddMealButton from './AddMealButton.tsx';
import SplitMealButton from './SplitMealButton.tsx';
import { useOutsideClick } from "../_MealPlannerFunctions/UIFunctions.tsx";

interface MealSelectionPanelProps {
    setShowMealSelectionPanel: (useState: boolean) => void;
    selectMeal: (recipe_id: number, user_id?: number) => void;
    setShowCreateRecipeModal: (useState: boolean) => void;
    getRecipeKindColor: (recipe: Recipe) => string;
    recipes: Recipe[];
    dayOfWeek: string;
    mealOfDay: string;
}

const MealSelectionPanel = ({ setShowMealSelectionPanel, selectMeal, setShowCreateRecipeModal, getRecipeKindColor, recipes, dayOfWeek, mealOfDay }: MealSelectionPanelProps) => {
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // Sorts recipes by lastAssigned date value in Meal Object. TODO: update `...sampleMeals` with database input
    const sortedRecipes = [...recipes].sort((a, b) => {
        return new Date(a.lastAssigned).getTime() - new Date(b.lastAssigned).getTime();
    });

    // Filters recipes by substring entered by user
    const filteredRecipes = sortedRecipes.filter(meal =>
        meal.title.toLowerCase().includes(searchQuery.toLowerCase())
    );

    const ref = useOutsideClick(() => {
        console.log('Clicked outside of MyComponent');
    });

    return (
        <div
            className="fixed inset-y-0 right-0 w-1/4 bg-gray-800 text-white shadow-lg transform transition-transform z-10 p-6 overflow-auto border-l border-gray-700"
            ref={ref}
        >
            {/* Meal Selection Panel Header */}
            <MealSelectionPanelHeader
                showMealSelectionPanel={setShowMealSelectionPanel}
                dayOfWeek={dayOfWeek}
                mealOfDay={mealOfDay}
            />

            {/* Search Input */}
            <MealSearchBar
                onChange={setSearchQuery}
                value={searchQuery}
            />

            {/* Meal List */}
            <MealOptionsList
                selectMeal={selectMeal}
                getRecipeKindColor={getRecipeKindColor}
                recipes={filteredRecipes}
            />

            {/* Assign Meal for Selected Slot */}
            <AddMealButton
                setShowCreateRecipeModal={setShowCreateRecipeModal}
            />

            {/* Assign Different Meals for Users for Selected Slot */}
            <SplitMealButton
                setShowCreateRecipeModal={setShowCreateRecipeModal}
            />

        </div>
    )
}

export default MealSelectionPanel;