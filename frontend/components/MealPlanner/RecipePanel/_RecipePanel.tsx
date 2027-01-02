import { useState } from 'react';

import PlannerPanel from '@/components/MealPlanner/PlannerPanel';
import { Recipe } from '@/types/MealPlanTypes';
import RecipePanelHeader from "./RecipePanelHeader";
import IngredientsList from "./IngredientsList";
import InstructionsList from "./InstructionsList";
import CanonicalView from "./CanonicalView";
import { swapRecipe, type Swaps } from "./recipeSwap";
import { useRecipeUnits } from "./useRecipeUnits";

interface RecipePanelProps {
    hidePanel: (useState: boolean) => void;
    changeMeal: () => void;
    getRecipeKindColor: (recipe: Recipe) => string;
    recipe: Recipe;
    // Whose meal this is, in a split slot: "Sunday's Dinner for Sam".
    mealLabel?: string;
    onEdit: () => void;
    // Clears the planned slot; left out when it no longer holds this recipe.
    clearMeal?: () => void;
    // A pick, clear or Undo is being saved.
    saving: boolean;
    // Why the last one did not (fully) go through.
    error: string | null;
}

const RecipePanel = ({ hidePanel, changeMeal, getRecipeKindColor, recipe, mealLabel, onEdit, clearMeal, saving, error }: RecipePanelProps) => {
    const [showCanonical, setShowCanonical] = useState(false);
    // Gone when the panel closes (F37).
    const [swaps, setSwaps] = useState<Swaps>(new Map());
    const used = swapRecipe(recipe, swaps);
    const units = useRecipeUnits(used);

    const chooseSubstitute = (lineId: number, substituteId: number | null) =>
        setSwaps(previous => new Map(previous).set(lineId, substituteId));

    return (
        <PlannerPanel id="recipePanel" onOutsideClick={() => hidePanel(false)} className="fixed inset-x-0 bottom-0 h-3/4 bg-gray-800 text-white shadow-lg transform transition-transform z-10 overflow-auto border-t border-gray-700 rounded-t-xl">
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
                    clearMeal={clearMeal}
                    saving={saving}
                />

                {mealLabel && <p className="-mt-4 mb-4 text-gray-300 [overflow-wrap:anywhere]">{mealLabel}</p>}

                {error && <p role="alert" className="mb-4 text-red-400 [overflow-wrap:anywhere]">{error}</p>}

                {showCanonical ? (
                    // Keyed on what a save can change, lines and steps included: CanonicalView
                    // fetches per recipeId only, so a same-id save must remount it to refetch.
                    <>
                        {used !== recipe && <p className="mb-4 text-gray-400">This is the recipe as saved, without your substitutes.</p>}
                        <CanonicalView key={JSON.stringify(recipe)} recipeId={recipe.id} />
                    </>
                ) : (
                    <>
                        {/* Recipe notes */}
                        <p className="text-gray-300 mb-6">{recipe.notes}</p>

                        {/* Ingredients */}
                        <IngredientsList recipe={recipe} used={used} onUse={chooseSubstitute} units={units} />

                        {/* Instructions */}
                        <InstructionsList recipe={used} units={units} />
                    </>
                )}
            </div>
        </PlannerPanel>
    )
}

export default RecipePanel;
