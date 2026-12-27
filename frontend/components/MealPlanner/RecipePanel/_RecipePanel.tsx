import { useState } from 'react';

import { Recipe } from '@/types/MealPlanTypes';
import RecipePanelHeader from "./RecipePanelHeader";
import IngredientsList from "./IngredientsList";
import InstructionsList from "./InstructionsList";
import CanonicalView from "./CanonicalView";
import { useRecipeUnits } from "./useRecipeUnits";

interface RecipePanelProps {
    hidePanel: (useState: boolean) => void;
    changeMeal: () => void;
    getRecipeKindColor: (recipe: Recipe) => string;
    recipe: Recipe;
    onEdit: () => void;
}

const RecipePanel = ({ hidePanel, changeMeal, getRecipeKindColor, recipe, onEdit }: RecipePanelProps) => {
    const [showCanonical, setShowCanonical] = useState(false);
    const units = useRecipeUnits(recipe);

    return (
        <div id="recipePanel" className="fixed inset-x-0 bottom-0 h-3/4 bg-gray-800 text-white shadow-lg transform transition-transform z-10 overflow-auto border-t border-gray-700 rounded-t-xl">
            <div className="p-4 sm:p-6">
                {/* Recipe Panel Header */}
                <RecipePanelHeader
                    hidePanel={hidePanel}
                    changeMeal={changeMeal}
                    toggleCanonical={() => setShowCanonical((prev) => !prev)}
                    showCanonical={showCanonical}
                    recipeTitle={recipe?.title}
                    recipeKindColor={recipe ? getRecipeKindColor(recipe) : ''}
                    onEdit={onEdit}
                />

                {showCanonical ? (
                    // Keyed on the fields a save can change: CanonicalView fetches
                    // per recipeId only, so a same-id save must remount it to refetch.
                    <CanonicalView key={`${recipe.id}:${recipe.title}:${recipe.abbreviation ?? ''}`} recipeId={recipe.id} />
                ) : (
                    <>
                        {/* Recipe notes */}
                        <p className="text-gray-300 mb-6">{recipe.notes}</p>

                        {/* Ingredients */}
                        <IngredientsList recipe={recipe} units={units} />

                        {/* Instructions */}
                        <InstructionsList recipe={recipe} units={units} />
                    </>
                )}
            </div>
        </div>
    )
}

export default RecipePanel;
