import { useState } from "react";

import { sampleMeals } from '../../../assets/database.ts';

import { Recipe } from '../../../types/MealPlanTypes.ts';
import MealSelectionPanelHeader from "./MealSelectionPanelHeader.tsx";
import MealSearchBar from './MealSearchBar.tsx';
import MealOptionsList from './MealOptionsList.tsx';
import AddMealButton from './AddMealButton.tsx';
import SplitMealButton from './SplitMealButton.tsx';

interface MealSelectionPanelProps {
    hidePanel: (useState: boolean) => void;
    selectMeal: (recipe: Recipe) => void;
    addMeal: (useState: boolean) => void;
}

const MealSelectionPanel = ({ hidePanel, selectMeal, addMeal }: MealSelectionPanelProps) => {
    
    const [searchQuery, setSearchQuery] = useState<string>('');
    
    // Sorts meals by lastAssigned date value in Meal Object. TODO: update `...sampleMeals` with database input
    const sortedMeals = [...sampleMeals].sort((a, b) => {
        return new Date(a.lastAssigned).getTime() - new Date(b.lastAssigned).getTime();
    });

    // Filters meals by substring entered by user
    const filteredMeals = sortedMeals.filter(meal =>
        meal.title.toLowerCase().includes(searchQuery.toLowerCase())
    );

    return (
        <div className="fixed inset-y-0 right-0 w-1/4 bg-gray-800 text-white shadow-lg transform transition-transform z-10 p-6 overflow-auto border-l border-gray-700">
            {/* Meal Selection Panel Header */}
            <MealSelectionPanelHeader hidePanel={hidePanel} />

            {/* Search Input */}
            <MealSearchBar value={searchQuery} onChange={setSearchQuery} />

            {/* Meal List */}
            <MealOptionsList meals={filteredMeals} selectMeal={selectMeal} />

            {/* Assign Meal for Day Button */}
            <AddMealButton onClick={addMeal} />

            {/* Assign Different Meals for Users for Day Button */}
            <SplitMealButton onClick={addMeal} />

        </div>
    )
}

export default MealSelectionPanel;