import { useState } from 'react';

import { Recipe } from '../../../types/MealPlanTypes.ts';
import RecipePanelHeader from "./RecipePanelHeader.tsx";
import IngredientsList from "./IngredientsList.tsx";
import InstructionsList from "./InstructionsList.tsx";
import CanonicalView from "./CanonicalView.tsx";

interface RecipePanelProps {
    hidePanel: (useState: boolean) => void;
    changeMeal: () => void;
    getRecipeKindColor: (recipe: Recipe) => string;
    recipe: Recipe;
}

const RecipePanel = ({ hidePanel, changeMeal, getRecipeKindColor, recipe }: RecipePanelProps) => {
    const [showCanonical, setShowCanonical] = useState(false);

    return (
        <div className="fixed inset-x-0 bottom-0 h-3/4 bg-gray-800 text-white shadow-lg transform transition-transform z-10 overflow-auto border-t border-gray-700 rounded-t-xl">
            <div className="p-6">
                {/* Recipe Panel Header */}
                <RecipePanelHeader
                    hidePanel={hidePanel}
                    changeMeal={changeMeal}
                    toggleCanonical={() => setShowCanonical((prev) => !prev)}
                    showCanonical={showCanonical}
                    recipeTitle={recipe?.title}
                    recipeKindColor={recipe ? getRecipeKindColor(recipe) : ''}
                />

                {showCanonical ? (
                    <CanonicalView recipeId={recipe.id} />
                ) : (
                    <>
                        {/* Recipe notes */}
                        <p className="text-gray-300 mb-6">{recipe.notes}</p>

                        {/* Ingredients */}
                        <IngredientsList recipe={recipe} />

                        {/* Instructions */}
                        <InstructionsList recipe={recipe} />
                    </>
                )}
            </div>
        </div>
    )
}

export default RecipePanel;
